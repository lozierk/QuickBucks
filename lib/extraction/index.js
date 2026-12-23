// The extraction module (docs/api-contract.md, "Extraction module").
// Shared by POST /api/statements/{id}/extract and evals/run.js, which must run
// the same code. It touches no database and imports nothing from Next.js, so it
// loads under plain `node` too. Relative imports only.
//
//   readStatementHeader({ pdf })                       -> card, period, page count
//   extractStatement({ pdf, header, rules, cardAnswers, onProgress })
//                                                      -> rows plus the R29/R31 checks
//   checkSummary, checkLines, isImportUnverified, buildChecks   (R29, R31, R30 note)
//   readPdfText, statementLinesFromText, countPdfPages          (the PDF's own text)

import { askHeader, askPrintedSummary, askPageRows, askCategories, MODEL_ID, getRequestCount } from './model.js';
import { readPdfText, statementLinesFromText, countPdfPages, missedLineId } from './pdf-text.js';
import { buildChecks, checkSummary, checkLines, isImportUnverified, summaryBlocksPosting, SUMMARY_FIELDS } from './checks.js';
import { ExtractionError } from './errors.js';
import { vendorKey } from '../vendor-key.js';
import { isCategoryId } from '../categories.js';

export {
  MODEL_ID,
  getRequestCount,
  readPdfText,
  statementLinesFromText,
  countPdfPages,
  missedLineId,
  buildChecks,
  checkSummary,
  checkLines,
  isImportUnverified,
  summaryBlocksPosting,
  SUMMARY_FIELDS,
  ExtractionError,
};

const PAGE_CONCURRENCY = 4;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Step 1. Reads only the card and the period. One model call. Touches no database.
// Resolves to { issuer, card_last4, period_start, period_end, pages_total }.
// pages_total is counted in code from the PDF, not read by the model.
export async function readStatementHeader({ pdf }) {
  const pages_total = await countPdfPages(pdf);
  const h = await askHeader(pdf);
  const card_last4 = String(h.card_last4 || '').replace(/\D/g, '').slice(-4);
  if (card_last4.length !== 4 || !ISO_DATE.test(h.period_start) || !ISO_DATE.test(h.period_end)) {
    throw new ExtractionError("the card number or statement period couldn't be read. No rows were imported.");
  }
  return {
    issuer: h.issuer.trim() || null,
    card_last4,
    period_start: h.period_start,
    period_end: h.period_end,
    pages_total,
  };
}

// Step 2. Reads the rows and returns them with the check results. Touches no database.
// All or nothing (R30): any page that fails fails the whole read, and no partial list is returned.
export async function extractStatement({ pdf, header, rules = [], cardAnswers = {}, onProgress }) {
  if (!header) throw new Error('extractStatement needs the header from readStatementHeader');

  const pdfText = await readPdfText(pdf);
  const pagesTotal = pdfText.pages_total;
  const ruleList = (rules || []).map((r) => ({ ...r, vendor_key: r.vendor_key || vendorKey(r.vendor) }));
  const knownVendors = [...new Set(ruleList.map((r) => r.vendor).filter(Boolean))];

  // The printed summary and the pages are read side by side.
  const summaryPromise = askPrintedSummary(pdf);
  summaryPromise.catch(() => {}); // a failure is reported when it is awaited below

  // Every physical page must come back with rows or the explicit "no transactions" marker (L12).
  let pagesRead = 0;
  let rowsFound = 0;
  const perPage = new Array(pagesTotal);
  const pageNumbers = Array.from({ length: pagesTotal }, (_, i) => i + 1);
  await runLimited(pageNumbers, PAGE_CONCURRENCY, async (page) => {
    const reply = await askPageRows(pdf, { page, pagesTotal, header, knownVendors });
    if (reply.rows.length === 0 && !reply.no_transactions) {
      throw new ExtractionError(`the model returned nothing for page ${page}. No rows were imported.`, { pages: [page] });
    }
    perPage[page - 1] = reply.rows;
    pagesRead += 1;
    rowsFound += reply.rows.length;
    if (onProgress) onProgress({ pages_read: pagesRead, pages_total: pagesTotal, rows_found: rowsFound });
  });

  const printed = await summaryPromise;

  // Rows keyed by page and line. `line` is the nth transaction starting on its page (L31).
  // Nothing is de-duplicated by value: two identical charges stay two rows (L11).
  const rows = [];
  perPage.forEach((pageRows, i) => {
    pageRows.forEach((r, j) => rows.push(normaliseRow(r, i + 1, j + 1)));
  });

  // Vendor rules (R9), matched on vendorKey. A Varies vendor has no category rule.
  const categoryRequest = [];
  for (const row of rows) {
    if (row.finance_charge || row.statement_component === 'payment') continue;
    const rule = ruleList.find((r) => r.vendor_key === vendorKey(row.vendor));
    if (rule && !rule.varies && isCategoryId(rule.category_id)) {
      row.category_id = rule.category_id;
      row.category_source = 'RULE';
    } else {
      categoryRequest.push(row);
    }
  }

  // The category call: every non-finance row whose vendor has no category rule,
  // Varies vendors included (decision D1). Card payments are Transfers and get no category.
  if (categoryRequest.length > 0) {
    const answers = await askCategories(
      categoryRequest.map((r, index) => ({ index, vendor: r.vendor, raw_description: r.raw_description, amount: r.amount }))
    );
    categoryRequest.forEach((row, index) => {
      const id = answers[index];
      if (isCategoryId(id)) {
        row.category_id = id;
        row.category_source = 'MODEL';
      } else {
        row.category_id = null; // off the list of 21, or no answer: left uncategorized (US-07)
        row.category_source = null;
      }
    });
  }

  // The card's answer for finance charges (R36), ahead of any vendor rule.
  const answer = cardAnswers ? cardAnswers[header.card_last4] : null;
  for (const row of rows) {
    if (!row.finance_charge) continue;
    if (answer === 'yes') {
      row.category_id = row.finance_charge_kind === 'interest' ? 'interest_other' : 'bank_and_card_fees';
      row.category_source = 'RULE';
      row.exclusion = null;
    } else if (answer === 'no') {
      row.category_id = null;
      row.category_source = null;
      row.exclusion = 'personal';
    } else {
      row.category_id = null;
      row.category_source = 'WAITING_ON_CARD';
    }
  }

  // The checks, in code (R29, R31).
  const statementLines = statementLinesFromText(pdfText, header);
  const printedSummary = cleanSummary(printed);
  const checks = buildChecks({ printedSummary, statementLines, rows });

  return {
    statement: {
      issuer: header.issuer,
      card_last4: header.card_last4,
      period_start: header.period_start,
      period_end: header.period_end,
      printed_summary: printedSummary,
    },
    rows: rows.map(publicRow),
    category_request: categoryRequest.map((r) => ({ page: r.page, line: r.line })),
    checks,
  };
}

function normaliseRow(r, page, line) {
  if (!ISO_DATE.test(r.date)) {
    throw new ExtractionError(`the model's reply on page ${page} had an unreadable date. No rows were imported.`, { pages: [page] });
  }
  let amount = Math.round(Number(r.amount) * 100) / 100;
  let direction = r.direction;
  // The sign is the truth (R34): a credit printed without a minus is made negative,
  // and a negative "charge" is a credit.
  if (direction === 'credit' && amount > 0) amount = -amount;
  if (direction === 'charge' && amount < 0) direction = 'credit';
  const component = r.statement_component;
  const finance = component === 'fee' || component === 'interest';
  let exclusion = null;
  if (component === 'payment') exclusion = 'transfer'; // card payments are Transfers (R6)
  else if (!finance && r.gas_or_car_repair) exclusion = 'personal'; // standard mileage rate (R35)
  return {
    page,
    line,
    raw_description: r.raw_description.trim(),
    date: r.date,
    amount,
    direction,
    statement_component: component,
    vendor: r.vendor.trim(),
    category_id: null,
    category_source: null,
    exclusion,
    finance_charge: finance,
    finance_charge_kind: finance ? component : null,
  };
}

function publicRow(r) {
  return {
    page: r.page,
    line: r.line,
    raw_description: r.raw_description,
    date: r.date,
    amount: r.amount,
    direction: r.direction,
    statement_component: r.statement_component,
    vendor: r.vendor,
    category_id: r.category_id,
    category_source: r.category_source,
    exclusion: r.exclusion,
    finance_charge: r.finance_charge,
    finance_charge_kind: r.finance_charge_kind,
  };
}

function cleanSummary(s) {
  const out = {};
  for (const f of SUMMARY_FIELDS) {
    const v = s ? s[f] : null;
    out[f] = typeof v === 'number' && Number.isFinite(v) ? v : null;
  }
  return out;
}

// Runs fn over items, at most `limit` at a time. The first failure rejects the whole run.
async function runLimited(items, limit, fn) {
  let next = 0;
  let failed = null;
  const worker = async () => {
    while (next < items.length && !failed) {
      const item = items[next++];
      try {
        await fn(item);
      } catch (err) {
        failed = failed || err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) throw failed;
}
