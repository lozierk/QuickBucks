// The gold eval (R33, docs/eval-plan.md).
// Runs the app's own extraction module on every case and prints a two-tier scorecard.
// It reads and writes no database.
//
//   npm run eval                          a full run: all nine cases, with the model
//   node evals/run.js --checks-only       the checks of the checks only, no model, not counted
//   node evals/run.js --case C04          one or more named cases (comma-separated); a partial
//                                         run for development, not a verdict, not counted
//   --by <name>                           who started the run, written to evals/runs.log
//
// Exit codes: 0 PASS, 1 FAIL, 2 the run couldn't start or finish, 3 the run limit.
// Every full run appends one line to evals/runs.log. At 10 lines a full run makes no
// model call and exits 3. Only the operator clears that, by typing --operator-approved
// himself. No agent passes it.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  readStatementHeader,
  extractStatement,
  checkSummary,
  checkLines,
  isImportUnverified,
  summaryBlocksPosting,
  readPdfText,
  statementLinesFromText,
  ExtractionError,
  MODEL_ID,
  getRequestCount,
} from '../lib/extraction/index.js';
import { vendorKey } from '../lib/vendor-key.js';
import { CATEGORIES } from '../lib/categories.js';
import { checkKey } from './key-check.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CASES_DIR = path.join(HERE, 'cases');
const RUNS_LOG = path.join(HERE, 'runs.log');
const RUN_LIMIT = 10;
const CATEGORY_BAR = 0.9;
const CASE_CONCURRENCY = 3;

const cents = (n) => Math.round(Number(n) * 100);
const pct = (num, den) => (den === 0 ? 'n/a' : `${((100 * num) / den).toFixed(1)}%`);
const frac = (num, den) => (den === 0 ? '-' : `${num}/${den}`);

// ── Arguments ──────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const args = { checksOnly: false, cases: null, by: 'unknown', operatorApproved: false, fixture: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--checks-only') args.checksOnly = true;
    else if (a === '--operator-approved') args.operatorApproved = true;
    else if (a === '--by') args.by = argv[++i] || 'unknown';
    else if (a.startsWith('--by=')) args.by = a.slice(5);
    else if (a === '--case') args.cases = (argv[++i] || '').split(',').filter(Boolean);
    else if (a.startsWith('--case=')) args.cases = a.slice(7).split(',').filter(Boolean);
    else if (a === '--score-fixture') args.fixture = argv[++i];
  }
  return args;
}

// ── Cases ──────────────────────────────────────────────────────────────────

function loadCase(id) {
  const dir = path.join(CASES_DIR, id);
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const card = read('card.json');
  return {
    id,
    key: read('key.json'),
    rules: read('rules.json'),
    card,
    cardAnswers: { [card.last4]: card.finance_charge_answer },
    pdf: fs.readFileSync(path.join(dir, 'statement.pdf')),
  };
}

function caseIds() {
  return fs.readdirSync(CASES_DIR).filter((d) => /^C\d+$/.test(d)).sort();
}

// ── Scoring ────────────────────────────────────────────────────────────────

// Matches extracted rows to key rows one to one on date, signed amount and
// direction. Page and line break ties.
function matchRows(keyRows, rows) {
  const used = new Set();
  const pairs = new Map(); // key index -> extracted index
  keyRows.forEach((k, ki) => {
    const candidates = rows
      .map((r, ri) => ({ r, ri }))
      .filter(({ r, ri }) => !used.has(ri) && r.date === k.date && cents(r.amount) === cents(k.amount) && r.direction === k.direction);
    if (candidates.length === 0) return;
    candidates.sort((a, b) => dist(a.r, k) - dist(b.r, k));
    used.add(candidates[0].ri);
    pairs.set(ki, candidates[0].ri);
  });
  const invented = rows.filter((_, ri) => !used.has(ri));
  return { pairs, invented };
}
const dist = (r, k) => Math.abs((r.page ?? 0) - k.page) * 1000 + Math.abs((r.line ?? 0) - k.line);

const rowLabel = (k) => `p${k.page} l${k.line} ${k.date} ${Number(k.amount).toFixed(2)} "${k.raw_description}"`;

// Scores one case. `result` is extractStatement's return value, or null with `error`.
export function scoreCase(c, result, error = null) {
  const keyRows = c.key.rows;
  const rows = result ? result.rows : [];
  const { pairs, invented } = matchRows(keyRows, rows);
  const got = (ki) => (pairs.has(ki) ? rows[pairs.get(ki)] : null);
  const answer = c.card.finance_charge_answer;
  const variesKeys = new Set(c.rules.filter((r) => r.varies).map((r) => r.vendor_key || vendorKey(r.vendor)));
  const asked = new Set((result ? result.category_request : []).map((x) => `${x.page}:${x.line}`));

  const s = {
    id: c.id,
    error,
    missed: keyRows.filter((_, ki) => !pairs.has(ki)),
    invented,
    category: { num: 0, den: 0, wrong: [] },
    ruleHit: { num: 0, den: 0, wrong: [] },
    varies: { num: 0, den: 0, wrong: [] },
    transfer: { num: 0, den: 0, wrong: [], wrongMarks: [] },
    finance: { num: 0, den: 0, wrong: [] },
    personal: { num: 0, den: 0 },
    vendor: { num: 0, den: 0 },
    r29: result ? result.checks.summary.status : '-',
    r31: result ? result.checks.lines.status : '-',
  };
  s.capturePass = !error && s.missed.length === 0 && invented.length === 0;

  keyRows.forEach((k, ki) => {
    const r = got(ki);
    const tally = (bucket, ok, why) => {
      bucket.den += 1;
      if (ok) bucket.num += 1;
      else if (bucket.wrong) bucket.wrong.push(`${rowLabel(k)}: ${why}`);
    };

    // Category agreement: every row the key leaves non-excluded (denominator from the key, S4).
    if (k.exclusion === null) {
      tally(s.category, r && k.category.includes(r.category_id), r ? `got ${r.category_id}, want ${k.category.join(' or ')}` : 'missed');
    }
    // C06's named rows: a rule hit must carry the rule's category, marked RULE.
    if (k.rule_hit) {
      tally(s.ruleHit, r && r.category_id === k.category[0] && r.category_source === 'RULE', r ? `got ${r.category_id} (${r.category_source})` : 'missed');
    }
    // A Varies vendor's row must come back MODEL, and must have been in the category call.
    if (variesKeys.has(vendorKey(k.vendor))) {
      const ok = r && r.category_source === 'MODEL' && asked.has(`${r.page}:${r.line}`);
      tally(s.varies, ok, r ? `source ${r.category_source}, ${asked.has(`${r.page}:${r.line}`) ? 'asked' : 'not in the category call'}` : 'missed');
    }
    // Transfer marking.
    if (k.exclusion === 'transfer') tally(s.transfer, r && r.exclusion === 'transfer', r ? `exclusion ${r.exclusion}` : 'missed');
    // Finance-charge handling by the card's answer (R36).
    if (k.finance_charge) {
      const ok =
        r &&
        r.finance_charge === true &&
        (answer === 'yes'
          ? r.category_id === k.category[0] && r.category_source === 'RULE'
          : r.category_id === null && r.exclusion === 'personal');
      tally(s.finance, ok, r ? `finance_charge ${r.finance_charge}, ${r.category_id} (${r.category_source}), exclusion ${r.exclusion}` : 'missed');
    }
    // Reported with no bar.
    if (k.exclusion === 'personal') tally(s.personal, r && r.exclusion === 'personal');
    tally(s.vendor, r && vendorKey(r.vendor) === vendorKey(k.vendor));
  });

  // A Transfer mark the key doesn't have is an R6 error and fails the Transfer bar.
  rows.forEach((r, ri) => {
    if (r.exclusion !== 'transfer') return;
    const ki = [...pairs.entries()].find(([, x]) => x === ri)?.[0];
    if (ki === undefined || keyRows[ki].exclusion !== 'transfer') {
      s.transfer.wrongMarks.push(`p${r.page} l${r.line} ${r.date} ${Number(r.amount).toFixed(2)} "${r.raw_description}" marked Transfer`);
    }
  });
  return s;
}

function verdict(scores, checks) {
  const sum = (field) =>
    scores.reduce((acc, s) => ({ num: acc.num + s[field].num, den: acc.den + s[field].den }), { num: 0, den: 0 });
  const t = {
    category: sum('category'),
    ruleHit: sum('ruleHit'),
    varies: sum('varies'),
    transfer: sum('transfer'),
    finance: sum('finance'),
    personal: sum('personal'),
    vendor: sum('vendor'),
    wrongTransfers: scores.reduce((a, s) => a + s.transfer.wrongMarks.length, 0),
  };
  const gates = {
    capture: scores.every((s) => s.capturePass),
    category: t.category.den > 0 && t.category.num / t.category.den >= CATEGORY_BAR,
    named: t.ruleHit.num === t.ruleHit.den && t.varies.num === t.varies.den,
    transfer: t.transfer.num === t.transfer.den && t.wrongTransfers === 0,
    finance: t.finance.num === t.finance.den,
    checks: checks.every((x) => x.pass),
  };
  return { t, gates, pass: Object.values(gates).every(Boolean) };
}

// ── The correct answer, as if extracted (for the checks of the checks) ─────

function keyAsExtraction(c) {
  const answer = c.card.finance_charge_answer;
  const ruleKeys = new Set(c.rules.filter((r) => !r.varies).map((r) => r.vendor_key || vendorKey(r.vendor)));
  const rows = c.key.rows.map((k) => {
    const finance = k.finance_charge;
    let source = null;
    if (finance) source = answer === 'yes' ? 'RULE' : null;
    else if (k.rule_hit) source = 'RULE';
    else if (k.component !== 'payment' && k.category) source = 'MODEL';
    return {
      page: k.page,
      line: k.line,
      raw_description: k.raw_description,
      date: k.date,
      amount: k.amount,
      direction: k.direction,
      statement_component: k.component,
      vendor: k.vendor,
      category_id: k.category ? k.category[0] : null,
      category_source: source,
      exclusion: k.exclusion,
      finance_charge: finance,
      finance_charge_kind: finance ? k.component : null,
    };
  });
  const category_request = rows
    .filter((r) => !r.finance_charge && r.statement_component !== 'payment' && !ruleKeys.has(vendorKey(r.vendor)))
    .map((r) => ({ page: r.page, line: r.line }));
  const checks = {
    unverified: false,
    summary: checkSummary(c.key.statement.summary, rows),
    lines: { status: 'pass', missed_lines: [], possibly_invented_row_ids: [] },
  };
  return { statement: {}, rows, category_request, checks };
}

// The three wrong inputs that must each make the scorer report FAIL (S4),
// plus one correct input that must PASS.
const FIXTURES = {
  'refund-marked-transfer': (cases) => {
    const c = cases.C05;
    const res = keyAsExtraction(c);
    const refund = res.rows.find((r) => r.statement_component === 'credit');
    refund.exclusion = 'transfer';
    return [c, res];
  },
  'rule-hit-source-model': (cases) => {
    const c = cases.C06;
    const res = keyAsExtraction(c);
    const hit = res.rows.find((r, i) => c.key.rows[i].rule_hit);
    hit.category_source = 'MODEL';
    return [c, res];
  },
  'finance-label-removed': (cases) => {
    const c = cases.C05;
    const res = keyAsExtraction(c);
    const fc = res.rows.find((r) => r.finance_charge);
    fc.finance_charge = false;
    fc.finance_charge_kind = null;
    return [c, res];
  },
  'correct-C06': (cases) => [cases.C06, keyAsExtraction(cases.C06)],
};

function runFixture(name) {
  const cases = { C05: loadCase('C05'), C06: loadCase('C06') };
  const [c, result] = FIXTURES[name](cases);
  const score = scoreCase(c, result);
  const v = verdict([score], []);
  console.log(`Scorer test "${name}" on ${c.id}: ${v.pass ? 'PASS' : 'FAIL'}`);
  for (const [gate, ok] of Object.entries(v.gates)) if (!ok) console.log(`  ${gate} bar not met`);
  return v.pass ? 0 : 1;
}

// ── Checks of the checks (no model) ────────────────────────────────────────

async function checksOfChecks(allCases) {
  const out = [];
  const check = (name, pass, detail = '') => out.push({ name, pass: Boolean(pass), detail });

  // The keys themselves.
  for (const c of Object.values(allCases)) {
    const problems = checkKey(c.key);
    check(`${c.id} key reproduces its printed figures`, problems.length === 0, problems.join('; '));
  }

  // One category list for the app and the eval.
  const json = JSON.parse(fs.readFileSync(path.join(HERE, 'categories.json'), 'utf8'));
  check('evals/categories.json is the app\'s list of 21', JSON.stringify(json) === JSON.stringify(CATEGORIES) && json.length === 21);

  // vendorKey (L16).
  const vk = [['Google-Ads', 'google ads'], ['Barnes & Noble', 'barnes and noble'], ['Café  Nero!', 'cafe nero'], ['  SP+ Parking ', 'sp parking']];
  check('vendorKey normalises case, accents, "&" and punctuation', vk.every(([a, b]) => vendorKey(a) === b));

  // R29 and R31 on a correct extraction, per case.
  const text = {};
  for (const c of Object.values(allCases)) {
    text[c.id] = await readPdfText(c.pdf);
    const lines = statementLinesFromText(text[c.id], c.key.statement);
    const rows = keyAsExtraction(c).rows;
    const r29 = checkSummary(c.key.statement.summary, rows).status;
    const r31 = checkLines(lines, rows).status;
    if (c.id === 'C07') {
      check('C07: R31 reports "couldn\'t run" (no text layer)', r31 === 'could_not_run', `got ${r31}`);
      check('C07: R29 passes on a correct extraction', r29 === 'match', `got ${r29}`);
    } else if (c.id === 'C08') {
      check('C08: R29 reports "no summary"', r29 === 'no_summary', `got ${r29}`);
      check('C08: R31 passes on a correct extraction', r31 === 'pass', `got ${r31}`);
    } else {
      check(`${c.id}: R29 and R31 pass on a correct extraction`, r29 === 'match' && r31 === 'pass', `R29 ${r29}, R31 ${r31}`);
    }
    if (lines) {
      const agree = c.key.rows.every((k) => lines.some((l) => l.page === k.page && l.line === k.line && l.date === k.date && cents(l.amount) === cents(k.amount)));
      check(`${c.id}: the PDF's text lines carry the key's page and line numbers`, agree);
    }
  }

  // C01: delete one correct row, then add a made-up one.
  {
    const c = allCases.C01;
    const lines = statementLinesFromText(text.C01, c.key.statement);
    const rows = keyAsExtraction(c).rows;
    const dropped = rows[3];
    const fewer = rows.filter((r) => r !== dropped);
    const s = checkSummary(c.key.statement.summary, fewer);
    const l = checkLines(lines, fewer);
    check('C01 minus one row: R29 flags it', s.status === 'mismatch' && s.blocks_posting, `status ${s.status}`);
    check(
      'C01 minus one row: R31 lists it as a missed line',
      l.status === 'flagged' && l.missed_lines.length === 1 && l.missed_lines[0].page === dropped.page && l.missed_lines[0].line === dropped.line,
      JSON.stringify(l.missed_lines)
    );
    const made = { ...rows[2], page: 1, line: 99, date: '2026-01-20', amount: 73.15, raw_description: 'NOT ON THE STATEMENT', vendor: 'Made Up' };
    const more = checkLines(lines, [...rows, made]);
    check('C01 plus a made-up row: R31 flags it as possibly invented', more.status === 'flagged' && more.possibly_invented_row_ids.length === 1 && more.possibly_invented_row_ids[0] === 'p1_l99', JSON.stringify(more.possibly_invented_row_ids));
  }

  // The unverified import (decision D3): both statuses together, and each alone.
  {
    const both = isImportUnverified('no_summary', 'could_not_run');
    const blocksBoth = summaryBlocksPosting({ status: 'no_summary', unverified: both });
    const summaryOnly = isImportUnverified('no_summary', 'pass');
    const linesOnly = isImportUnverified('match', 'could_not_run');
    const blocksSummaryOnly = summaryBlocksPosting({ status: 'no_summary', unverified: summaryOnly });
    const blocksLinesOnly = summaryBlocksPosting({ status: 'match', unverified: linesOnly });
    const confirmed = summaryBlocksPosting({ status: 'confirmed_anyway', unverified: true, confirmed_at: '2026-12-01T00:00:00Z' });
    check('Unverified import: no_summary + could_not_run is unverified and blocks posting', both && blocksBoth);
    check('Unverified import: either status alone is not unverified and does not block', !summaryOnly && !linesOnly && !blocksSummaryOnly && !blocksLinesOnly);
    check('Unverified import: a confirmation unblocks it', confirmed === false);
  }

  // The scorer, against three wrong inputs (S4) and one correct one. Each runs in
  // its own process, so its own exit code is what is checked.
  for (const name of Object.keys(FIXTURES)) {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--score-fixture', name], { encoding: 'utf8' });
    const shouldPass = name.startsWith('correct');
    const ok = shouldPass ? run.status === 0 && /PASS/.test(run.stdout) : run.status !== 0 && /FAIL/.test(run.stdout);
    check(`Scorer: "${name}" ${shouldPass ? 'passes' : 'fails with a non-zero exit'}`, ok, `exit ${run.status}: ${run.stdout.trim()}`);
  }
  return out;
}

// ── evals/runs.log ─────────────────────────────────────────────────────────

function countRuns() {
  if (!fs.existsSync(RUNS_LOG)) return 0;
  return fs.readFileSync(RUNS_LOG, 'utf8').split('\n').filter((l) => l.trim() !== '').length;
}

function logStart(by) {
  let prefix = '';
  if (fs.existsSync(RUNS_LOG)) {
    const text = fs.readFileSync(RUNS_LOG, 'utf8');
    if (text.length > 0 && !text.endsWith('\n')) prefix = '\n'; // an interrupted run left its line open
  }
  fs.appendFileSync(RUNS_LOG, `${prefix}${new Date().toISOString()} by=${by.replace(/\s+/g, '_')} model=${MODEL_ID} start`);
}

function logEnd(seconds, requests, code) {
  fs.appendFileSync(RUNS_LOG, ` end elapsed=${seconds}s requests=${requests} exit=${code}\n`);
}

// ── Printing ───────────────────────────────────────────────────────────────

function printScorecard(scores, checks, v, cases) {
  const line = (cols) => cols.map(([w, s]) => String(s).padEnd(w)).join('');
  console.log('');
  console.log(line([[6, 'Case'], [9, 'Capture'], [8, 'Missed'], [10, 'Invented'], [11, 'Category'], [10, 'Transfer'], [9, 'Finance'], [9, 'Vendor'], [12, 'R29'], [14, 'R31']]));
  for (const s of scores) {
    console.log(
      line([
        [6, s.id],
        [9, s.capturePass ? 'PASS' : 'FAIL'],
        [8, s.missed.length],
        [10, s.invented.length],
        [11, frac(s.category.num, s.category.den)],
        [10, frac(s.transfer.num, s.transfer.den)],
        [9, frac(s.finance.num, s.finance.den)],
        [9, frac(s.vendor.num, s.vendor.den)],
        [12, s.r29],
        [14, s.r31],
      ])
    );
  }
  const { t, gates } = v;
  const ok = (b) => (b ? 'PASS' : 'FAIL');
  console.log('');
  console.log('Capture tier (hard gate, exact)');
  console.log(`  Cases captured exactly: ${scores.filter((s) => s.capturePass).length}/${scores.length}  ${ok(gates.capture)}`);
  console.log('Judgment tier');
  console.log(`  Category agreement: ${frac(t.category.num, t.category.den)} = ${pct(t.category.num, t.category.den)} (bar 90%)  ${ok(gates.category)}`);
  console.log(`  C06 rule-hit rows carry the rule's category, marked RULE: ${frac(t.ruleHit.num, t.ruleHit.den)}; Varies rows MODEL and asked: ${frac(t.varies.num, t.varies.den)} (bar 100%)  ${ok(gates.named)}`);
  console.log(`  Transfer marking: ${frac(t.transfer.num, t.transfer.den)} = ${pct(t.transfer.num, t.transfer.den)}; wrong Transfer marks: ${t.wrongTransfers} (bar 100%, none wrong)  ${ok(gates.transfer)}`);
  console.log(`  Finance-charge handling: ${frac(t.finance.num, t.finance.den)} = ${pct(t.finance.num, t.finance.den)} (bar 100%)  ${ok(gates.finance)}`);
  console.log(`  Personal marking: ${frac(t.personal.num, t.personal.den)} = ${pct(t.personal.num, t.personal.den)} (no bar)`);
  console.log(`  Vendor cleanup: ${frac(t.vendor.num, t.vendor.den)} = ${pct(t.vendor.num, t.vendor.den)} (no bar)`);
  printChecks(checks);

  const failures = [];
  for (const s of scores) {
    if (s.error) failures.push(`${s.id}: extraction failed: ${s.error}`);
    for (const k of s.missed) failures.push(`${s.id}: missed ${rowLabel(k)}`);
    for (const r of s.invented) failures.push(`${s.id}: invented p${r.page} l${r.line} ${r.date} ${Number(r.amount).toFixed(2)} ${r.direction} "${r.raw_description}"`);
    for (const w of s.category.wrong) failures.push(`${s.id}: category ${w}`);
    for (const w of s.ruleHit.wrong) failures.push(`${s.id}: rule-hit row ${w}`);
    for (const w of s.varies.wrong) failures.push(`${s.id}: Varies row ${w}`);
    for (const w of s.transfer.wrong) failures.push(`${s.id}: Transfer row ${w}`);
    for (const w of s.transfer.wrongMarks) failures.push(`${s.id}: wrong Transfer mark ${w}`);
    for (const w of s.finance.wrong) failures.push(`${s.id}: finance charge ${w}`);
  }
  if (failures.length) {
    console.log('');
    console.log('Rows involved');
    for (const f of failures) console.log(`  ${f}`);
  }
  console.log('');
  console.log(`OVERALL: ${v.pass ? 'PASS' : 'FAIL'}`);
}

function printChecks(checks) {
  const failed = checks.filter((c) => !c.pass);
  console.log(`Checks of the checks: ${checks.length - failed.length}/${checks.length}  ${failed.length ? 'FAIL' : 'PASS'}`);
  for (const c of failed) console.log(`  FAILED: ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
}

// ── Main ───────────────────────────────────────────────────────────────────

async function runLimited(items, limit, fn) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.fixture) return runFixture(args.fixture);

  const ids = caseIds();
  let allCases;
  try {
    allCases = Object.fromEntries(ids.map((id) => [id, loadCase(id)]));
  } catch (err) {
    console.log(`The eval could not start: ${err.message}`);
    return 2;
  }

  if (args.checksOnly) {
    const checks = await checksOfChecks(allCases);
    console.log(`QuickBucks eval: checks of the checks only (no model, not a full run)`);
    for (const c of checks) console.log(`  ${c.pass ? 'pass' : 'FAIL'}  ${c.name}${!c.pass && c.detail ? ` (${c.detail})` : ''}`);
    printChecks(checks);
    return checks.every((c) => c.pass) ? 0 : 1;
  }

  // A run that names every case calls the model on all nine, so it is a full run:
  // it is counted in evals/runs.log and checked against the limit of ten.
  const partial = Boolean(args.cases) && new Set(args.cases).size < ids.length;
  const runIds = partial ? args.cases : ids;
  for (const id of runIds) {
    if (!allCases[id]) {
      console.log(`The eval could not start: no case ${id}`);
      return 2;
    }
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.log('The eval could not start: ANTHROPIC_API_KEY is not set. Run it as npm run eval.');
    return 2;
  }

  if (!partial) {
    const used = countRuns();
    if (used >= RUN_LIMIT && !args.operatorApproved) {
      console.log('10 full eval runs used. Stop and ask the operator.');
      return 3;
    }
    logStart(args.by);
  }

  const started = Date.now();
  const finish = (code) => {
    const seconds = Math.round((Date.now() - started) / 1000);
    if (!partial) logEnd(seconds, getRequestCount(), code);
    console.log('');
    console.log(`Elapsed: ${Math.floor(seconds / 60)}m ${seconds % 60}s`);
    console.log(`Model requests: ${getRequestCount()}`);
    console.log(`Exit code: ${code}`);
    return code;
  };

  console.log(`QuickBucks extraction eval: model ${MODEL_ID}, ${runIds.length} case(s)${partial ? ' (partial run: not a verdict, not counted in evals/runs.log)' : ''}`);

  const scores = {};
  let fatal = null;
  await runLimited(runIds, CASE_CONCURRENCY, async (id) => {
    if (fatal) return;
    const c = allCases[id];
    const t0 = Date.now();
    try {
      const header = await readStatementHeader({ pdf: c.pdf });
      const result = await extractStatement({ pdf: c.pdf, header, rules: c.rules, cardAnswers: c.cardAnswers });
      scores[id] = scoreCase(c, result);
    } catch (err) {
      if (err instanceof ExtractionError) scores[id] = scoreCase(c, null, err.message);
      else fatal = err;
    }
    process.stderr.write(`  ${id} read in ${Math.round((Date.now() - t0) / 1000)}s\n`);
  });

  if (fatal) {
    console.log(`The eval could not finish: ${fatal.message} (model ${MODEL_ID})`);
    return finish(2);
  }

  const checks = await checksOfChecks(allCases);
  const ordered = runIds.map((id) => scores[id]);
  const v = verdict(ordered, checks);
  printScorecard(ordered, checks, v, allCases);
  return finish(v.pass ? 0 : 1);
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.log(`The eval could not finish: ${err.message}`);
    process.exit(2);
  }
);
