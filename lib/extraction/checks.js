// The extraction checks, done in code and never by the model.
//   R29  checkSummary: the extracted rows against the statement's printed summary.
//   R31  checkLines:   the extracted rows against the PDF's own text, line by line.
//   R30  isImportUnverified: neither check could run (decision D3).
//
// All money arithmetic is in integer cents.
// Which printed figure a row counts in comes from its statement_component and
// the sign of its amount (docs/eval-plan.md, "What each printed figure includes"),
// never from its exclusion. For a posted row the caller passes amount_at_posting.

const cents = (n) => Math.round(Number(n) * 100);
const money = (c) => Math.round(c) / 100;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// The printed-summary fields, as both the eval keys and the model's reading use them.
// Any field the statement doesn't print is null.
export const SUMMARY_FIELDS = [
  'previous_balance',
  'payments',
  'other_credits',
  'purchases',
  'fees',
  'interest',
  'new_balance',
  'transaction_count',
  'total_charges',
  'total_credits',
  'payments_and_credits_subtotal',
  'purchases_subtotal',
  'fees_and_interest_subtotal',
];

// The extracted side of every figure, from rows of { statement_component, amount }.
export function extractedFigures(rows) {
  const sum = (pred) => rows.filter(pred).reduce((acc, r) => acc + cents(r.amount), 0);
  const is = (...names) => (r) => names.includes(r.statement_component);
  return {
    transaction_count: rows.length,
    total_charges: sum((r) => cents(r.amount) > 0),
    total_credits: sum((r) => cents(r.amount) < 0),
    all_rows: sum(() => true),
    payments_and_credits_subtotal: sum(is('payment', 'credit')),
    purchases_subtotal: sum(is('purchase')),
    fees_and_interest_subtotal: sum(is('fee', 'interest')),
  };
}

// R29. Returns { status, blocks_posting, figures, confirmed_at }, the shape of
// Statement.checks.summary in docs/api-contract.md.
//   printed:  the printed summary (SUMMARY_FIELDS), or null
//   rows:     [{ statement_component, amount }]
//   options:  { unverified, confirmed_at }
export function checkSummary(printed, rows, { unverified = false, confirmed_at = null } = {}) {
  const p = printed || {};
  const x = extractedFigures(rows || []);
  const figures = [];

  const add = (name, label, statement, extracted, isCount = false) => {
    if (isCount) {
      figures.push({ name, label, statement, extracted, difference: extracted - statement });
    } else {
      const s = cents(statement);
      figures.push({ name, label, statement: money(s), extracted: money(extracted), difference: money(extracted - s) });
    }
  };

  if (isNum(p.transaction_count)) add('transaction_count', 'Transactions', p.transaction_count, x.transaction_count, true);
  if (isNum(p.total_charges)) add('total_charges', 'Total charges', Math.abs(p.total_charges), x.total_charges);
  if (isNum(p.total_credits)) add('total_credits', 'Total credits', -Math.abs(p.total_credits), x.total_credits);
  if (isNum(p.previous_balance) && isNum(p.new_balance)) {
    add('new_balance', 'Balance equation (new balance)', p.new_balance, cents(p.previous_balance) + x.all_rows);
  }
  if (isNum(p.payments_and_credits_subtotal)) {
    add('payments_and_credits_subtotal', 'Payments and credits subtotal', -Math.abs(p.payments_and_credits_subtotal), x.payments_and_credits_subtotal);
  }
  if (isNum(p.purchases_subtotal)) add('purchases_subtotal', 'Purchases subtotal', Math.abs(p.purchases_subtotal), x.purchases_subtotal);
  if (isNum(p.fees_and_interest_subtotal)) {
    add('fees_and_interest_subtotal', 'Fees and interest subtotal', p.fees_and_interest_subtotal, x.fees_and_interest_subtotal);
  }

  let status;
  if (figures.length === 0) status = 'no_summary';
  else if (figures.some((f) => f.difference !== 0)) status = 'mismatch';
  else status = 'match';
  if (confirmed_at) status = 'confirmed_anyway';

  return {
    status,
    blocks_posting: summaryBlocksPosting({ status, unverified, confirmed_at }),
    figures,
    confirmed_at: confirmed_at || null,
  };
}

// The note under R30 and decision D3: an import is unverified when the summary
// check found no summary and the line check could not run.
export function isImportUnverified(summaryStatus, linesStatus) {
  return summaryStatus === 'no_summary' && linesStatus === 'could_not_run';
}

// blocks_posting is true in two cases only: a mismatch, or an unverified
// import that hasn't been confirmed. A confirmation clears both.
export function summaryBlocksPosting({ status, unverified = false, confirmed_at = null }) {
  if (confirmed_at || status === 'confirmed_anyway') return false;
  return status === 'mismatch' || Boolean(unverified);
}

// R31. Matches statement lines (from statementLinesFromText) to rows.
//   lines: [{ id, page, line, text, date, amount }], or null when the PDF has no text layer
//   rows:  [{ id?, page?, line?, date, amount, raw_description? }]
//          page and line are null for a row added by hand with no statement line.
// Returns { status, missed_lines, possibly_invented_row_ids }.
// A row with no id is reported by its position, "p<page>_l<line>".
// Line-check flags never block posting on their own (T4).
export function checkLines(lines, rows) {
  if (!lines) return { status: 'could_not_run', missed_lines: [], possibly_invented_row_ids: [] };

  const rowList = (rows || []).map((r, i) => ({ r, i, key: rowKey(r, i) }));
  const lineTaken = new Set();
  const rowTaken = new Set();
  const pair = (li, ri) => {
    lineTaken.add(li);
    rowTaken.add(ri);
  };

  // Pass 1: same page and line, same amount.
  lines.forEach((l, li) => {
    const hit = rowList.find(
      ({ r, i }) => !rowTaken.has(i) && r.page === l.page && r.line === l.line && cents(r.amount) === cents(l.amount)
    );
    if (hit) pair(li, hit.i);
  });

  // Pass 2: by content, for rows with no position or whose position didn't line up.
  // Same date and amount; the nearest position breaks a tie.
  lines.forEach((l, li) => {
    if (lineTaken.has(li)) return;
    const candidates = rowList.filter(
      ({ r, i }) => !rowTaken.has(i) && r.date === l.date && cents(r.amount) === cents(l.amount)
    );
    if (candidates.length === 0) return;
    candidates.sort((a, b) => distance(a.r, l) - distance(b.r, l));
    pair(li, candidates[0].i);
  });

  // Pass 3: same page and line whatever the content, for a row edited in Review.
  lines.forEach((l, li) => {
    if (lineTaken.has(li)) return;
    const hit = rowList.find(({ r, i }) => !rowTaken.has(i) && r.page === l.page && r.line === l.line);
    if (hit) pair(li, hit.i);
  });

  const missed_lines = lines
    .filter((_, li) => !lineTaken.has(li))
    .map((l) => ({ id: l.id, page: l.page, line: l.line, text: l.text, date: l.date, amount: l.amount }));
  const possibly_invented_row_ids = rowList.filter(({ i }) => !rowTaken.has(i)).map(({ key }) => key);

  return {
    status: missed_lines.length === 0 && possibly_invented_row_ids.length === 0 ? 'pass' : 'flagged',
    missed_lines,
    possibly_invented_row_ids,
  };
}

function rowKey(r, i) {
  if (r.id) return r.id;
  if (r.page != null && r.line != null) return `p${r.page}_l${r.line}`;
  return `row_${i}`;
}

function distance(r, l) {
  if (r.page == null || r.line == null) return 1e6;
  return Math.abs(r.page - l.page) * 1000 + Math.abs(r.line - l.line);
}

// Both checks together, in the shape of Statement.checks.
export function buildChecks({ printedSummary, statementLines, rows, confirmed_at = null }) {
  const lines = checkLines(statementLines, rows);
  const raw = checkSummary(printedSummary, rows);
  const unverified = isImportUnverified(raw.status, lines.status);
  const summary = checkSummary(printedSummary, rows, { unverified, confirmed_at });
  return { unverified, summary, lines };
}
