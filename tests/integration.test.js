// QA integration test (baseline QA, MVP). Standalone script, run against the running app:
//   node --env-file=.env tests/integration.test.js
// Signs up its own fresh qa-test-<timestamp> user through Supabase Auth with the
// publishable key (the password is random, kept in memory, never printed). Never uses
// the demo user. Reads three eval statements through the app (C09, C01, C05), which
// calls the model through the app; it does not run evals/run.js and adds nothing to
// evals/runs.log. Prints one PASS or FAIL line per check and exits non-zero on any FAIL.

import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import ExcelJS from 'exceljs';
import { api, upload, BASE } from './helpers.js';
import { vendorKey } from '../lib/vendor-key.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pdf = (c) => fs.readFileSync(path.join(ROOT, `evals/cases/${c}/statement.pdf`));

let failures = 0;
let passes = 0;
function check(name, ok, detail = '') {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  -- ${detail}` : ''}`);
}
const j = (x) => String(JSON.stringify(x)).slice(0, 400);

async function signUp(label) {
  const email = `qa-test-${label}-${Date.now()}@example.com`;
  const password = randomBytes(18).toString('base64url');
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error || !data.session) throw new Error(`sign up failed for ${email}: ${error ? error.message : 'no session'}`);
  return { email, token: data.session.access_token };
}

// Calls extract and polls the statement for progress while it runs (US-31).
async function extractWithProgress(token, id) {
  const seen = [];
  let done = false;
  const call = api(`/api/statements/${id}/extract`, { token, method: 'POST' }).finally(() => (done = true));
  while (!done) {
    await new Promise((r) => setTimeout(r, 700));
    const s = await api(`/api/statements/${id}`, { token });
    if (s.data && s.data.progress) seen.push(`${s.data.status}:${s.data.progress.pages_read}/${s.data.progress.pages_total}:${s.data.progress.rows_found}`);
  }
  return { res: await call, seen: [...new Set(seen)] };
}

const rowsOf = async (token, statementId) => (await api(`/api/review-rows?statement_id=${statementId}`, { token })).data.rows;
const byLine = (rows, line) => rows.find((r) => r.statement_line && r.statement_line.line === line);
const stmt = async (token, id) => (await api(`/api/statements/${id}`, { token })).data;
const rules = async (token) => (await api('/api/vendor-rules', { token })).data.rules;
const ruleFor = (list, key) => list.find((r) => r.vendor_key === key);

async function main() {
  console.log(`QA integration test against ${BASE}`);
  const me = await signUp('int');
  const T = me.token;
  console.log(`Signed up a fresh QA user (${me.email.replace(/-\d+@/, '-<ts>@')})`);

  // ── Auth: 401 on every route with no token and with an invalid token ─────────
  const zero = '00000000-0000-4000-8000-000000000000';
  const routes = [
    ['GET', '/api/categories'], ['GET', '/api/cards'], ['POST', '/api/cards/4821/finance-charge-answer'],
    ['GET', '/api/statements'], ['POST', '/api/statements'], ['GET', `/api/statements/${zero}`],
    ['POST', `/api/statements/${zero}/extract`], ['GET', `/api/statements/${zero}/file`],
    ['POST', `/api/statements/${zero}/confirm-import`], ['POST', `/api/statements/${zero}/discard`],
    ['GET', '/api/review-rows'], ['POST', '/api/review-rows'], ['GET', `/api/review-rows/${zero}`],
    ['PATCH', `/api/review-rows/${zero}`], ['DELETE', `/api/review-rows/${zero}`], ['POST', `/api/review-rows/${zero}/post`],
    ['POST', '/api/review-rows/post-ready'], ['GET', '/api/vendor-rules'], ['GET', '/api/ledger-rows?year=2026'],
    ['GET', `/api/ledger-rows/${zero}`], ['PATCH', `/api/ledger-rows/${zero}`], ['POST', `/api/ledger-rows/${zero}/void`],
    ['GET', '/api/ledger/summary'], ['GET', '/api/audit-log'], ['GET', '/api/exports/xlsx?year=2026'], ['GET', '/api/exports/ytd-csv'],
  ];
  let noTok = 0;
  let badTok = 0;
  const bad401 = [];
  for (const [method, p] of routes) {
    const a = await api(p, { method });
    const b = await api(p, { method, token: 'not-a-real-token' });
    const ok = (r) => r.status === 401 && r.data.error === 'not_signed_in' && r.data.message === 'You are not signed in.';
    if (ok(a)) noTok++; else bad401.push(`${method} ${p} none:${a.status}`);
    if (ok(b)) badTok++; else bad401.push(`${method} ${p} bad:${b.status}`);
  }
  check(`AUTH no token -> 401 not_signed_in "You are not signed in." on ${routes.length} routes`, noTok === routes.length, bad401.join('; '));
  check(`AUTH invalid token -> 401 not_signed_in on ${routes.length} routes`, badTok === routes.length, bad401.join('; '));

  // ── Categories ───────────────────────────────────────────────────────────────
  const cats = (await api('/api/categories', { token: T })).data.categories;
  const want = JSON.parse(fs.readFileSync(path.join(ROOT, 'evals/categories.json'), 'utf8'));
  const wantIds = (Array.isArray(want) ? want : want.categories).map((c) => c.id);
  check('CATEGORIES 21, in R35 order, same as evals/categories.json', cats.length === 21 && j(cats.map((c) => c.id)) === j(wantIds), j(cats.map((c) => c.id)));
  check('CATEGORIES label carries the Schedule C line ("Travel (line 24a)")', cats.find((c) => c.id === 'travel').label === 'Travel (line 24a)');
  check('CATEGORIES no Personal or Transfer', !cats.some((c) => /personal|transfer/i.test(c.id + c.name)));

  // ── Upload errors ────────────────────────────────────────────────────────────
  const notPdf = await upload(T, Buffer.from('hello, this is not a pdf'), 'notes.pdf');
  check('UPLOAD non-PDF -> 400 not_a_pdf "Please upload a PDF statement."', notPdf.status === 400 && notPdf.data.error === 'not_a_pdf' && notPdf.data.message === 'Please upload a PDF statement.', j(notPdf));
  check('UPLOAD non-PDF imports nothing', (await api('/api/statements', { token: T })).data.statements.length === 0);

  // ── Statement A: C09, a new card ─────────────────────────────────────────────
  const upA = await upload(T, pdf('C09'), 'lichen_nov_2026.pdf');
  check('UPLOAD C09 -> 201 status uploaded', upA.status === 201 && upA.data.status === 'uploaded', j(upA));
  const A = upA.data.id;
  const exA = await extractWithProgress(T, A);
  check('EXTRACT C09 -> 200 status ready', exA.res.status === 200 && exA.res.data.status === 'ready', j(exA.res));
  console.log(`      progress seen while reading C09: ${exA.seen.join(' | ') || '(none)'}`);
  check('PROGRESS statement record reports pages_read/pages_total/rows_found while reading', exA.seen.some((s) => s.startsWith('reading:')), exA.seen.join('|'));
  let sA = await stmt(T, A);
  check('C09 issuer/card/period', sA.issuer === 'Lichen Card Services' && sA.card.last4 === '4821' && sA.period_start === '2026-11-01' && sA.period_end === '2026-11-30', j([sA.issuer, sA.card, sA.period_start, sA.period_end]));
  check('C09 R29 summary status "match", blocks_posting false', sA.checks.summary.status === 'match' && sA.checks.summary.blocks_posting === false, j(sA.checks.summary));
  check('C09 R29 figures include count, charges, credits and balance equation', ['transaction_count', 'total_charges', 'total_credits', 'new_balance'].every((n) => sA.checks.summary.figures.some((f) => f.name === n)), j(sA.checks.summary.figures.map((f) => f.name)));
  check('C09 R31 line check "pass", no missed lines, none possibly invented', sA.checks.lines.status === 'pass' && sA.checks.lines.missed_lines.length === 0 && sA.checks.lines.possibly_invented_row_ids.length === 0, j(sA.checks.lines));
  check('C09 needs_card_answer true (new card)', sA.needs_card_answer === true && sA.card.finance_charge_answer === null);
  let rA = await rowsOf(T, A);
  check('C09 15 Review rows', rA.length === 15, `got ${rA.length}`);
  check('ROWS sorted by page and line', rA.every((r, i) => r.statement_line.line === i + 1));
  check('ROWS every amount signed and direction agrees', rA.every((r) => (r.direction === 'charge') === (r.amount > 0)));
  const pay = byLine(rA, 2);
  check('PAYMENT pre-marked transfer, credit, negative', pay.exclusion === 'transfer' && pay.direction === 'credit' && pay.amount < 0 && pay.blocked_reasons.includes('excluded'), j(pay));
  const gas = byLine(rA, 9);
  check('GAS (Shell) pre-marked personal', gas.exclusion === 'personal', j(gas));
  const intr = byLine(rA, 15);
  check('INTEREST waiting on card: no category, source WAITING_ON_CARD, blocked waiting_on_card_question', intr.finance_charge && intr.category_id === null && intr.category_source === 'WAITING_ON_CARD' && intr.blocked_reasons.includes('waiting_on_card_question'), j(intr));
  check('ZOOM vendor cleaned up, MODEL source, blocked no_business_purpose', byLine(rA, 1).vendor === 'Zoom' && byLine(rA, 1).category_source === 'MODEL' && byLine(rA, 1).blocked_reasons.includes('no_business_purpose'), j(byLine(rA, 1)));
  check('ROWS have a category on every non-excluded non-finance row', rA.filter((r) => !r.exclusion && !r.finance_charge).every((r) => r.category_id));

  // Duplicate by file hash, renamed.
  const dupA = await upload(T, pdf('C09'), 'renamed_copy.pdf');
  check('DUPLICATE identical file renamed -> 409 duplicate_statement "This statement was already imported."', dupA.status === 409 && dupA.data.error === 'duplicate_statement' && dupA.data.message === 'This statement was already imported.', j(dupA));
  check('DUPLICATE adds no statement', (await api('/api/statements', { token: T })).data.statements.length === 1);

  // Card answer: Yes.
  const badAns = await api('/api/cards/4821/finance-charge-answer', { token: T, method: 'POST', body: { answer: 'maybe' } });
  check('CARD answer "maybe" -> 400 invalid_answer', badAns.status === 400 && badAns.data.error === 'invalid_answer', j(badAns));
  const noCard = await api('/api/cards/9999/finance-charge-answer', { token: T, method: 'POST', body: { answer: 'yes' } });
  check('CARD unknown card -> 404 not_found "No card ending 9999."', noCard.status === 404 && noCard.data.error === 'not_found' && noCard.data.message === 'No card ending 9999.', j(noCard));
  const ans = await api('/api/cards/4821/finance-charge-answer', { token: T, method: 'POST', body: { answer: 'yes' } });
  check('CARD answer yes -> 201, rows_updated 1', ans.status === 201 && ans.data.card.finance_charge_answer === 'yes' && ans.data.rows_updated === 1, j(ans));
  const again = await api('/api/cards/4821/finance-charge-answer', { token: T, method: 'POST', body: { answer: 'no' } });
  check('CARD answer twice -> 409 already_answered', again.status === 409 && again.data.error === 'already_answered', j(again));
  rA = await rowsOf(T, A);
  check('INTEREST after Yes: Interest: other, RULE, not waiting', byLine(rA, 15).category_id === 'interest_other' && byLine(rA, 15).category_source === 'RULE' && !byLine(rA, 15).blocked_reasons.includes('waiting_on_card_question'), j(byLine(rA, 15)));
  check('C09 needs_card_answer false after answer', (await stmt(T, A)).needs_card_answer === false);

  // ── Review edits (R4, R7, R10, R21) ─────────────────────────────────────────
  const id = (line) => byLine(rA, line).id;
  const patch = (rowId, body) => api(`/api/review-rows/${rowId}`, { token: T, method: 'PATCH', body });

  let p = await patch(id(1), { vendor: 'Zoom Video' });
  check('REVIEW vendor edit saved', p.status === 200 && p.data.vendor === 'Zoom Video' && (await api(`/api/review-rows/${id(1)}`, { token: T })).data.vendor === 'Zoom Video', j(p));
  await patch(id(1), { vendor: 'Zoom' });

  p = await patch(id(1), { category_id: 'not_a_category' });
  check('REVIEW invalid category -> 400 invalid_category', p.status === 400 && p.data.error === 'invalid_category', j(p));

  p = await patch(id(1), { rule_choice: 'update_rule' });
  check('REVIEW rule_choice with no category change -> 400 no_category_change', p.status === 400 && p.data.error === 'no_category_change', j(p));

  p = await patch(id(15), { category_id: 'bank_and_card_fees', rule_choice: 'update_rule' });
  check('REVIEW finance-charge rule_choice -> 400 rule_choice_not_allowed', p.status === 400 && p.data.error === 'rule_choice_not_allowed', j(p));
  p = await patch(id(15), { category_id: 'bank_and_card_fees' });
  check('REVIEW finance-charge category change: only that row, source null, no pending choice', p.status === 200 && p.data.category_id === 'bank_and_card_fees' && p.data.category_source === null && p.data.category_changed_pending_choice === false, j(p));
  check('REVIEW finance-charge edit saves no vendor rule, card answer unchanged', (await rules(T)).length === 0 && (await api('/api/cards', { token: T })).data.cards[0].finance_charge_answer === 'yes');
  await patch(id(15), { category_id: 'interest_other' });

  // Adobe: update_rule.
  p = await patch(id(3), { category_id: 'office_expense', rule_choice: 'update_rule' });
  let rl = await rules(T);
  const adobeKey = vendorKey(byLine(rA, 3).vendor);
  check(`RULE update_rule: row RULE, rule "${adobeKey}" -> office_expense saved`, p.data.category_source === 'RULE' && p.data.rule_choice === 'update_rule' && ruleFor(rl, adobeKey)?.category_id === 'office_expense', j([p.data, rl]));

  // Delta (line 4): vendor_varies.
  p = await patch(id(4), { category_id: 'commissions_and_fees', rule_choice: 'vendor_varies' });
  rl = await rules(T);
  const deltaKey = vendorKey(byLine(rA, 4).vendor);
  check(`RULE vendor_varies: row source null, "${deltaKey}" marked varies with no category`, p.data.category_source === null && ruleFor(rl, deltaKey)?.varies === true && ruleFor(rl, deltaKey)?.category_id === null, j([p.data.category_source, ruleFor(rl, deltaKey)]));
  check('RULE other Delta rows in Review keep their category (line 8 still travel, MODEL)', (await api(`/api/review-rows/${id(8)}`, { token: T })).data.category_id === 'travel');

  // Marriott (line 7): just_this_once.
  p = await patch(id(7), { category_id: 'deductible_meals', rule_choice: 'just_this_once' });
  const marriottKey = vendorKey(byLine(rA, 7).vendor);
  check(`RULE just_this_once: row source null, no "${marriottKey}" rule`, p.data.category_source === null && p.data.rule_choice === 'just_this_once' && !ruleFor(await rules(T), marriottKey), j(p.data));

  // AWS (line 5): category changed with no choice -> pending.
  p = await patch(id(5), { category_id: 'utilities' });
  check('RULE no choice: source null, category_changed_pending_choice true', p.data.category_source === null && p.data.category_changed_pending_choice === true, j(p.data));

  // Exclusion round trip.
  p = await patch(id(9), { exclusion: null });
  check('EXCLUDE set to none saved', p.data.exclusion === null && (await api(`/api/review-rows/${id(9)}`, { token: T })).data.exclusion === null);
  p = await patch(id(9), { exclusion: 'transfer' });
  check('EXCLUDE set to transfer saved and blocks (excluded)', p.data.exclusion === 'transfer' && p.data.blocked_reasons.includes('excluded'));
  await patch(id(9), { exclusion: 'personal' });

  // Business purpose of only spaces counts as empty.
  p = await patch(id(10), { business_purpose: '    ' });
  check('PURPOSE only spaces still blocked no_business_purpose', p.data.can_post === false && p.data.blocked_reasons.includes('no_business_purpose'), j(p.data));
  let post = await api(`/api/review-rows/${id(10)}/post`, { token: T, method: 'POST' });
  check('POST without purpose -> 422 not_ready with blocked_reasons', post.status === 422 && post.data.error === 'not_ready' && post.data.blocked_reasons.includes('no_business_purpose'), j(post));
  post = await api(`/api/review-rows/${id(2)}/post`, { token: T, method: 'POST' });
  check('POST excluded row -> 422 not_ready excluded', post.status === 422 && post.data.blocked_reasons.includes('excluded'), j(post));

  // Purposes for rows we will post.
  for (const line of [1, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]) await patch(id(line), { business_purpose: `Client work line ${line}` });

  // R21 + readiness refresh: amount edit breaks totals, restoring fixes them.
  p = await patch(id(6), { amount: 455 });
  check('AMOUNT edit -> differs_from_statement true', p.data.differs_from_statement === true && p.data.amount === 455, j(p.data));
  sA = await stmt(T, A);
  check('AMOUNT edit -> R29 mismatch, blocks_posting', sA.checks.summary.status === 'mismatch' && sA.checks.summary.blocks_posting === true, j(sA.checks.summary));
  const chargesFig = sA.checks.summary.figures.find((f) => f.name === 'total_charges');
  check('MISMATCH figure shows statement, extracted, difference 5.00', chargesFig && Math.abs(chargesFig.difference - 5) < 0.001, j(chargesFig));
  let r10 = (await api(`/api/review-rows/${id(10)}`, { token: T })).data;
  check('READINESS other rows blocked statement_totals_mismatch after a breaking edit', r10.can_post === false && r10.blocked_reasons.includes('statement_totals_mismatch'), j(r10));
  p = await patch(id(6), { amount: 450 });
  sA = await stmt(T, A);
  r10 = (await api(`/api/review-rows/${id(10)}`, { token: T })).data;
  check('READINESS restoring the amount -> R29 match and other rows can_post again', sA.checks.summary.status === 'match' && r10.can_post === true, j([sA.checks.summary.status, r10.blocked_reasons]));
  check('DIFFERS tag stays after the amount is changed back (one-way by spec)', p.data.differs_from_statement === true);

  // Add row by hand, then delete it.
  const addBad = await api('/api/review-rows', { token: T, method: 'POST', body: { statement_id: A, date: '2026-11-20', amount: -10, direction: 'charge', vendor: 'X' } });
  check('ADD ROW sign mismatch -> 400 sign_mismatch', addBad.status === 400 && addBad.data.error === 'sign_mismatch', j(addBad));
  const addMissing = await api('/api/review-rows', { token: T, method: 'POST', body: { statement_id: A, amount: 10 } });
  check('ADD ROW missing fields -> 400 invalid_row', addMissing.status === 400 && addMissing.data.error === 'invalid_row', j(addMissing));
  const added = await api('/api/review-rows', { token: T, method: 'POST', body: { statement_id: A, date: '2026-11-20', amount: 12.5, direction: 'charge', vendor: 'Blue Bottle Coffee' } });
  check('ADD ROW -> 201 added_by_hand, statement_line null, purchase', added.status === 201 && added.data.added_by_hand === true && added.data.statement_line === null && added.data.statement_component === 'purchase', j(added));
  sA = await stmt(T, A);
  check('ADD ROW -> R29 mismatch (count +1)', sA.checks.summary.status === 'mismatch', j(sA.checks.summary.figures));
  const del = await api(`/api/review-rows/${added.data.id}`, { token: T, method: 'DELETE' });
  check('DELETE review row -> 204', del.status === 204, j(del));
  sA = await stmt(T, A);
  check('DELETE -> row listed in deleted_rows with original values; R29 back to match', sA.deleted_rows.some((d) => d.id === added.data.id && d.vendor === 'Blue Bottle Coffee' && d.amount === 12.5) && sA.checks.summary.status === 'match', j([sA.deleted_rows, sA.checks.summary.status]));
  check('DELETE -> row gone from the queue (GET -> 404)', (await api(`/api/review-rows/${added.data.id}`, { token: T })).status === 404);

  // Confirm import on a matching statement.
  const ntc = await api(`/api/statements/${A}/confirm-import`, { token: T, method: 'POST', body: { reason: 'x' } });
  check('CONFIRM on a matching statement -> 409 nothing_to_confirm', ntc.status === 409 && ntc.data.error === 'nothing_to_confirm', j(ntc));

  // Post singles.
  post = await api(`/api/review-rows/${id(1)}/post`, { token: T, method: 'POST' });
  check('POST Zoom -> 201, ledger id equals Review id, statement link and line', post.status === 201 && post.data.id === id(1) && post.data.statement.id === A && post.data.statement.card_last4 === '4821' && post.data.statement_line.line === 1 && post.data.amount_at_posting === 15.99, j(post));
  check('POST Zoom -> Review row gone (404)', (await api(`/api/review-rows/${id(1)}`, { token: T })).status === 404);
  rl = await rules(T);
  check('POST saves a rule for a vendor with no rule (zoom -> software)', ruleFor(rl, vendorKey(byLine(rA, 1).vendor))?.category_id === 'software_and_subscriptions', j(rl));
  const rulesBeforeVaries = j((await rules(T)).map((r) => [r.vendor_key, r.category_id, r.varies]));
  post = await api(`/api/review-rows/${id(8)}/post`, { token: T, method: 'POST' });
  check('POST a Varies vendor row (Delta) saves no rule; vendor stays Varies', post.status === 201 && j((await rules(T)).map((r) => [r.vendor_key, r.category_id, r.varies])) === rulesBeforeVaries, j(await rules(T)));
  post = await api(`/api/review-rows/${id(7)}/post`, { token: T, method: 'POST' });
  check('POST after just_this_once saves no Marriott rule', post.status === 201 && !ruleFor(await rules(T), marriottKey), j(await rules(T)));
  post = await api(`/api/review-rows/${id(5)}/post`, { token: T, method: 'POST' });
  check('POST with pending choice counts as Update rule (AWS -> utilities)', post.status === 201 && ruleFor(await rules(T), vendorKey(byLine(rA, 5).vendor))?.category_id === 'utilities', j(await rules(T)));
  post = await api(`/api/review-rows/${id(6)}/post`, { token: T, method: 'POST' });
  check('POST WeWork keeps differs_from_statement after posting', post.status === 201 && post.data.differs_from_statement === true, j(post.data));
  post = await api(`/api/review-rows/${id(15)}/post`, { token: T, method: 'POST' });
  check('POST interest row posts as interest_other and saves no vendor rule', post.status === 201 && post.data.category_id === 'interest_other' && !ruleFor(await rules(T), vendorKey(byLine(rA, 15).vendor)), j(await rules(T)));
  const auditAfterReview = (await api('/api/audit-log', { token: T })).data.entries;
  check('R7 no audit entry from any Review edit, add, delete or post', auditAfterReview.length === 0, j(auditAfterReview));

  // ── Statement B: C01, same card 4821, different period ─────────────────────
  const upB = await upload(T, pdf('C01'), 'lichen_jan_2026.pdf');
  const B = upB.data.id;
  const exB = await extractWithProgress(T, B);
  check('C01 same card, different period imports normally', upB.status === 201 && exB.res.status === 200, j(exB.res));
  const sB = await stmt(T, B);
  check('C01 card already answered: needs_card_answer false', sB.needs_card_answer === false, j(sB.card));
  let rB = await rowsOf(T, B);
  const byRaw = (rows, re) => rows.find((r) => r.statement_line && re.test(r.statement_line.raw_description));
  const zoomB = byRaw(rB, /ZOOM/i);
  check('RULE applies on a later statement: Zoom RULE software_and_subscriptions', zoomB && zoomB.category_source === 'RULE' && zoomB.category_id === 'software_and_subscriptions', j(zoomB));
  const deltaB = byRaw(rB, /DELTA/i);
  console.log(`      vendor names: C09 line 4 "${byLine(rA, 4).vendor}", C01 Delta row "${deltaB && deltaB.vendor}"`);
  check('VARIES vendor on a later statement arrives MODEL', deltaB && deltaB.category_source === 'MODEL', j(deltaB && [deltaB.vendor, deltaB.category_source]));

  // Card-and-period duplicate: a different file (one byte appended) for the same card and period as B.
  const c01b = Buffer.concat([pdf('C01'), Buffer.from('\n% qa variant\n')]);
  const upB2 = await upload(T, c01b, 'lichen_jan_2026_v2.pdf');
  check('C01 variant: a different file hash uploads (201)', upB2.status === 201, j(upB2));
  const exB2 = await api(`/api/statements/${upB2.data.id}/extract`, { token: T, method: 'POST' });
  const sB2 = await stmt(T, upB2.data.id);
  check('DUPLICATE same card and period -> 409 duplicate_statement, kept as failed duplicate_period, no rows', exB2.status === 409 && exB2.data.error === 'duplicate_statement' && sB2.status === 'failed' && sB2.error_code === 'duplicate_period' && (await rowsOf(T, upB2.data.id)).length === 0, j([exB2, sB2.status, sB2.error_code, sB2.error]));
  console.log(`      duplicate_period message: ${sB2.error}`);

  // Discard B (nothing posted) with and without reason, then the variant imports normally.
  const dNo = await api(`/api/statements/${B}/discard`, { token: T, method: 'POST', body: { reason: '   ' } });
  check('DISCARD blank reason -> 400 reason_required', dNo.status === 400 && dNo.data.error === 'reason_required', j(dNo));
  const deletedBefore = (await stmt(T, B)).deleted_rows.length;
  const dB = await api(`/api/statements/${B}/discard`, { token: T, method: 'POST', body: { reason: 'QA: re-uploading a corrected copy' } });
  check('DISCARD -> 200 status discarded', dB.status === 200 && dB.data.status === 'discarded', j(dB));
  check('DISCARD rows leave the queue and are not listed under deleted_rows', (await rowsOf(T, B)).length === 0 && dB.data.deleted_rows.length === deletedBefore && (await api(`/api/review-rows/${zoomB.id}`, { token: T })).status === 404);
  const dAudit = (await api(`/api/audit-log?statement_id=${B}`, { token: T })).data.entries;
  check('DISCARD audit entry: discard_statement, status ready -> discarded, reason, who', dAudit.length === 1 && dAudit[0].action === 'discard_statement' && dAudit[0].field === 'status' && dAudit[0].old_value === 'ready' && dAudit[0].new_value === 'discarded' && dAudit[0].who === me.email && dAudit[0].reason === 'QA: re-uploading a corrected copy', j(dAudit));
  const dAgain = await api(`/api/statements/${B}/discard`, { token: T, method: 'POST', body: { reason: 'again' } });
  check('DISCARD twice -> 409 already_discarded', dAgain.status === 409 && dAgain.data.error === 'already_discarded', j(dAgain));
  const listed = (await api('/api/statements', { token: T })).data.statements.find((s) => s.id === B);
  check('DISCARD statement still listed with status discarded (record kept)', listed && listed.status === 'discarded');
  const exB3 = await extractWithProgress(T, upB2.data.id);
  check('After discard, the same card and period imports normally (failed duplicate retried -> ready)', exB3.res.status === 200 && exB3.res.data.status === 'ready', j(exB3.res));
  const reup = await upload(T, pdf('C01'), 'lichen_jan_2026_again.pdf');
  check('After discard, the same file uploads again as a new statement (201)', reup.status === 201 && reup.data.id !== B, j(reup));
  // That new upload duplicates the now-ready variant by card and period; discard it so it stays out of the way.
  await api(`/api/statements/${reup.data.id}/discard`, { token: T, method: 'POST', body: { reason: 'QA cleanup' } });
  const B2 = upB2.data.id;
  const dPosted = await api(`/api/statements/${A}/discard`, { token: T, method: 'POST', body: { reason: 'try' } });
  check('DISCARD a statement with posted rows -> 409 has_posted_rows', dPosted.status === 409 && dPosted.data.error === 'has_posted_rows' && dPosted.data.message === "This statement has posted rows and can't be discarded.", j(dPosted));

  // ── Statement C: C05, new card 3390, answered No ────────────────────────────
  const upC = await upload(T, pdf('C05'), 'card_3390_apr_2026.pdf');
  const C = upC.data.id;
  const exC = await extractWithProgress(T, C);
  check('C05 reads (layout B) -> ready, needs_card_answer', exC.res.status === 200 && (await stmt(T, C)).needs_card_answer === true, j(exC.res));
  const ansNo = await api('/api/cards/3390/finance-charge-answer', { token: T, method: 'POST', body: { answer: 'no' } });
  check('CARD answer no -> 201, rows_updated 3', ansNo.status === 201 && ansNo.data.rows_updated === 3, j(ansNo));
  let rC = await rowsOf(T, C);
  const fcC = rC.filter((r) => r.finance_charge);
  check('CARD No: every finance charge (incl. the -39.00 fee reversal) uncategorized, Personal, source null', fcC.length === 3 && fcC.every((r) => r.category_id === null && r.exclusion === 'personal' && r.category_source === null) && fcC.some((r) => r.amount === -39), j(fcC.map((r) => [r.amount, r.category_id, r.exclusion, r.category_source])));
  const adobeC = byRaw(rC, /ADOBE/i);
  console.log(`      vendor names: C05 Adobe "${adobeC && adobeC.vendor}", Marriott "${byRaw(rC, /MARRIOTT/i)?.vendor}"`);
  check('RULE update_rule applies on the next statement: Adobe RULE office_expense', adobeC && adobeC.category_source === 'RULE' && adobeC.category_id === 'office_expense', j(adobeC && [adobeC.vendor, adobeC.category_id, adobeC.category_source]));
  const marriottC = byRaw(rC, /MARRIOTT/i);
  check('Just this once saved no rule: Marriott on the next statement is MODEL', marriottC && marriottC.category_source === 'MODEL', j(marriottC));
  const refund = rC.find((r) => r.statement_component === 'credit');
  check('REFUND is a credit with a negative amount', refund && refund.amount < 0 && refund.direction === 'credit', j(refund));

  // Post all ready across two statements (A and C).
  for (const r of rC.filter((x) => !x.exclusion).slice(0, 6)) await api(`/api/review-rows/${r.id}`, { token: T, method: 'PATCH', body: { business_purpose: 'QA client work' } });
  await api(`/api/review-rows/${refund.id}`, { token: T, method: 'PATCH', body: { business_purpose: 'Refund of a client trip' } });
  const before = await api('/api/review-rows', { token: T });
  const readyIds = before.data.rows.filter((r) => r.can_post).map((r) => r.id);
  const readyStatements = new Set(before.data.rows.filter((r) => r.can_post).map((r) => r.statement_id));
  const pa = await api('/api/review-rows/post-ready', { token: T, method: 'POST', body: {} });
  check('POST ALL READY posts every ready row', pa.status === 200 && pa.data.posted === readyIds.length && j([...pa.data.posted_row_ids].sort()) === j([...readyIds].sort()), j([pa, readyIds.length]));
  check('POST ALL READY spans more than one statement', readyStatements.size >= 2 && readyStatements.has(A) && readyStatements.has(C), j([...readyStatements]));
  check('POST ALL READY lists skipped rows with reasons', pa.data.skipped.length > 0 && pa.data.skipped.every((s) => s.review_row_id && s.blocked_reasons.length > 0), j(pa.data.skipped.slice(0, 3)));
  const after = await api('/api/review-rows', { token: T });
  check('POST ALL READY: skipped rows stay in Review', after.data.rows.length === pa.data.skipped.length, `${after.data.rows.length} vs ${pa.data.skipped.length}`);

  // Confirm import anyway on C: break its totals with an amount edit.
  const cRow = (await rowsOf(T, C)).find((r) => !r.finance_charge && r.direction === 'charge');
  await api(`/api/review-rows/${cRow.id}`, { token: T, method: 'PATCH', body: { amount: cRow.amount + 1 } });
  let sC = await stmt(T, C);
  check('C05 amount edit -> mismatch', sC.checks.summary.status === 'mismatch');
  const cNo = await api(`/api/statements/${C}/confirm-import`, { token: T, method: 'POST', body: { reason: '  ' } });
  check('CONFIRM blank reason -> 400 reason_required', cNo.status === 400 && cNo.data.error === 'reason_required', j(cNo));
  const cOk = await api(`/api/statements/${C}/confirm-import`, { token: T, method: 'POST', body: { reason: 'QA: statement total is wrong, rows are right' } });
  check('CONFIRM -> confirmed_anyway, blocks_posting false, confirmed_at set', cOk.status === 200 && cOk.data.checks.summary.status === 'confirmed_anyway' && cOk.data.checks.summary.blocks_posting === false && cOk.data.checks.summary.confirmed_at, j(cOk.data.checks && cOk.data.checks.summary));
  const cAudit = (await api(`/api/audit-log?statement_id=${C}`, { token: T })).data.entries;
  check('CONFIRM audit entry: confirm_import, mismatch -> confirmed_anyway, reason, differing figures in details', cAudit.length === 1 && cAudit[0].action === 'confirm_import' && cAudit[0].old_value === 'mismatch' && cAudit[0].new_value === 'confirmed_anyway' && cAudit[0].details && j(cAudit[0].details).includes('total_charges'), j(cAudit));
  check('CONFIRM unlocks posting for that row', (await api(`/api/review-rows/${cRow.id}`, { token: T })).data.blocked_reasons.includes('statement_totals_mismatch') === false);

  // ── Ledger ──────────────────────────────────────────────────────────────────
  const summ = (await api('/api/ledger/summary', { token: T })).data;
  check('SUMMARY default year 2026, years [2026], months 2026-04 and 2026-11', summ.year === 2026 && j(summ.years) === '[2026]' && summ.months.includes('2026-04') && summ.months.includes('2026-11'), j([summ.year, summ.years, summ.months]));
  const nov = (await api('/api/ledger-rows?month=2026-11', { token: T })).data;
  const apr = (await api('/api/ledger-rows?month=2026-04', { token: T })).data;
  const yr = (await api('/api/ledger-rows?year=2026', { token: T })).data;
  check('LEDGER month total equals the sum of its rows', Math.abs(nov.total - nov.rows.reduce((a, r) => a + (r.void ? 0 : r.amount), 0)) < 0.005, j(nov.total));
  check('LEDGER Year total equals the sum of month totals', Math.abs(yr.total - summ.months.reduce((a, m) => a + summ.month_totals[m], 0)) < 0.005 && Math.abs(yr.total - summ.grand_total) < 0.005, j([yr.total, summ.month_totals, summ.grand_total]));
  check('LEDGER month rows sorted by date', nov.rows.every((r, i, a) => i === 0 || a[i - 1].date <= r.date));
  check('LEDGER refund posted negative and reduces the April total', apr.rows.some((r) => r.id === refund.id && r.amount < 0));
  check('LEDGER no excluded row reached the ledger (no payment, no Shell, no finance-charge rows on card 3390)', !yr.rows.some((r) => r.statement_component === 'payment' || r.vendor === 'Shell' || (r.statement.card_last4 === '3390' && ['fee', 'interest'].includes(r.statement_component))));
  const travel = summ.categories.find((c) => c.category_id === 'travel');
  const drill = (await api('/api/ledger-rows?month=2026-11&category_id=travel', { token: T })).data;
  check('DRILL-DOWN rows add up to the grid cell', travel && Math.abs(drill.total - travel.by_month['2026-11']) < 0.005 && drill.rows.every((r) => r.category_id === 'travel'), j([drill.total, travel]));
  check('SUMMARY row totals add up to the grand total', Math.abs(summ.categories.reduce((a, c) => a + c.total, 0) - summ.grand_total) < 0.005);
  const inv = await api('/api/ledger-rows', { token: T });
  check('LEDGER no period -> 400 invalid_period', inv.status === 400 && inv.data.error === 'invalid_period', j(inv));

  // Detail, edits, history.
  const zoomL = id(1);
  let det = (await api(`/api/ledger-rows/${zoomL}`, { token: T })).data;
  check('DETAIL source: card, period, file name, page and line; history empty', det.row.statement.card_last4 === '4821' && det.row.statement.period_start === '2026-11-01' && det.row.statement.file_name === 'lichen_nov_2026.pdf' && det.row.statement_line.page === 1 && det.row.statement_line.line === 1 && det.history.length === 0, j(det));
  const file = await api(`/api/statements/${A}/file`, { token: T });
  const fileRes = file.status === 200 ? await fetch(file.data.url) : null;
  const fileBytes = fileRes ? Buffer.from(await fileRes.arrayBuffer()) : Buffer.alloc(0);
  check('OPEN STATEMENT signed URL returns the original PDF bytes', file.status === 200 && fileRes.status === 200 && fileBytes.equals(pdf('C09')), j(file));
  let e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { vendor: 'Zoom Pro' } } });
  check('LEDGER edit without reason -> 400 reason_required', e.status === 400 && e.data.error === 'reason_required', j(e));
  e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { vendor: 'Zoom' }, reason: 'same' } });
  check('LEDGER edit with no real change -> 400 no_changes', e.status === 400 && e.data.error === 'no_changes', j(e));
  e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { business_purpose: '  ' }, reason: 'x' } });
  check('LEDGER blank business purpose -> 400 business_purpose_required', e.status === 400 && e.data.error === 'business_purpose_required', j(e));
  e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { category_id: 'nope' }, reason: 'x' } });
  check('LEDGER invalid category -> 400 invalid_category', e.status === 400 && e.data.error === 'invalid_category', j(e));
  const rulesBeforeLedger = j(await rules(T));
  e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { vendor: 'Zoom Video', category_id: 'office_expense' }, reason: 'QA: annual plan' } });
  check('LEDGER two-field edit -> 200, two audit entries with who/field/old/new/reason', e.status === 200 && e.data.history.length === 2 && e.data.history.every((h) => h.who === me.email && h.reason === 'QA: annual plan' && h.action === 'edit') && e.data.history.some((h) => h.field === 'vendor' && h.old_value === 'Zoom' && h.new_value === 'Zoom Video') && e.data.history.some((h) => h.field === 'category_id' && h.old_value === 'software_and_subscriptions' && h.new_value === 'office_expense'), j(e.data.history));
  check('LEDGER category edit does not touch vendor rules', j(await rules(T)) === rulesBeforeLedger);
  check('LEDGER other-field edit sets no differs tag', e.data.row.differs_from_statement === false);
  check('LEDGER edit persists on re-read', (await api(`/api/ledger-rows/${zoomL}`, { token: T })).data.row.vendor === 'Zoom Video');
  const sAbefore = j((await stmt(T, A)).checks.summary);
  e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { amount: 19.99 }, reason: 'QA: price went up' } });
  check('LEDGER amount edit -> differs_from_statement true, amount_at_posting unchanged, amount history "15.99" -> "19.99"', e.data.row.differs_from_statement === true && e.data.row.amount_at_posting === 15.99 && e.data.history.some((h) => h.field === 'amount' && h.old_value === '15.99' && h.new_value === '19.99'), j(e.data));
  check('LEDGER amount edit does not change the statement R29 check', j((await stmt(T, A)).checks.summary) === sAbefore);
  const histN = e.data.history.length;
  e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { notes: '   ' }, reason: 'QA whitespace notes' } });
  const histAfterWs = (await api(`/api/ledger-rows/${zoomL}`, { token: T })).data.history.length;
  console.log(`      whitespace-only Notes edit answered ${e.status} ${e.data && e.data.error ? e.data.error : ''}; history ${histN} -> ${histAfterWs}`);
  check('LEDGER whitespace-only Notes edit adds no history entry', histAfterWs === histN, `${histN} -> ${histAfterWs}`);
  const tricky = 'Paid for "Acme, Inc." kickoff\nsecond line';
  e = await api(`/api/ledger-rows/${zoomL}`, { token: T, method: 'PATCH', body: { changes: { notes: tricky }, reason: 'QA note' } });
  check('LEDGER notes with comma, quote and line break saved', e.status === 200 && e.data.row.notes === tricky, j(e));
  check('HISTORY oldest first', e.data.history.every((h, i, a) => i === 0 || a[i - 1].created_at <= h.created_at));
  // Move one November row into June, so a populated month sits between April and November.
  const juneRow = id(11);
  e = await api(`/api/ledger-rows/${juneRow}`, { token: T, method: 'PATCH', body: { changes: { date: '2026-06-15' }, reason: 'QA: date was wrong' } });
  check('LEDGER date edit moves the row to the June tab', e.status === 200 && (await api('/api/ledger-rows?month=2026-06', { token: T })).data.rows.some((r) => r.id === juneRow), j(e));

  // Void.
  const voidId = id(12);
  const novBefore = (await api('/api/ledger-rows?month=2026-11', { token: T })).data.total;
  const voidRow = (await api(`/api/ledger-rows/${voidId}`, { token: T })).data.row;
  let v = await api(`/api/ledger-rows/${voidId}/void`, { token: T, method: 'POST', body: { reason: '' } });
  check('VOID without reason -> 400 reason_required', v.status === 400 && v.data.error === 'reason_required', j(v));
  v = await api(`/api/ledger-rows/${voidId}/void`, { token: T, method: 'POST', body: { reason: 'QA: duplicate charge' } });
  check('VOID -> void true, voided_at set, history has void false -> true with reason', v.status === 200 && v.data.row.void === true && v.data.row.voided_at && v.data.history.some((h) => h.action === 'void' && h.field === 'void' && h.old_value === 'false' && h.new_value === 'true' && h.reason === 'QA: duplicate charge'), j(v));
  const novAfter = (await api('/api/ledger-rows?month=2026-11', { token: T })).data;
  check('VOID row stays on its tab, marked, out of the month total', novAfter.rows.some((r) => r.id === voidId && r.void) && Math.abs(novBefore - voidRow.amount - novAfter.total) < 0.005, j([novBefore, voidRow.amount, novAfter.total]));
  const summ2 = (await api('/api/ledger/summary', { token: T })).data;
  check('VOID leaves the Summary grid and Year total', Math.abs(summ.grand_total - summ2.grand_total - voidRow.amount) < 0.005 || Math.abs(summ2.grand_total - (summ.grand_total - voidRow.amount + 4)) < 0.005, j([summ.grand_total, summ2.grand_total, voidRow.amount]));
  v = await api(`/api/ledger-rows/${voidId}/void`, { token: T, method: 'POST', body: { reason: 'again' } });
  check('VOID twice -> 409 already_void', v.status === 409 && v.data.error === 'already_void', j(v));
  v = await api(`/api/ledger-rows/${voidId}`, { token: T, method: 'PATCH', body: { changes: { vendor: 'X' }, reason: 'x' } });
  check('EDIT a void row -> 409 row_is_void', v.status === 409 && v.data.error === 'row_is_void', j(v));
  v = await api(`/api/ledger-rows/${voidId}`, { token: T, method: 'DELETE' });
  check('DELETE a ledger row -> 405 method_not_allowed', v.status === 405 && v.data.error === 'method_not_allowed' && v.data.message === "Posted rows can't be deleted. Void the row instead.", j(v));
  check('VOID does not change the statement R29 check', (await stmt(T, A)).checks.summary.status === 'match');
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const r = await api('/api/audit-log', { token: T, method: m, body: {} });
    check(`AUDIT LOG ${m} -> 405`, r.status === 405, j(r));
  }

  // ── Exports ─────────────────────────────────────────────────────────────────
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const ledgerTotals = {};
  for (const m of ['2026-04', '2026-06', '2026-11']) ledgerTotals[m] = (await api(`/api/ledger-rows?month=${m}`, { token: T })).data.total;
  const xr = await fetch(`${BASE}/api/exports/xlsx?months=2026-04,2026-11`, { headers: { Authorization: `Bearer ${T}` } });
  const xName = (xr.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1];
  check('XLSX 200, spreadsheet content type', xr.status === 200 && xr.headers.get('content-type').includes('spreadsheetml'), `${xr.status}`);
  check(`XLSX file name QuickBucks_2026-04_to_2026-11_exported_${today}.xlsx`, xName === `QuickBucks_2026-04_to_2026-11_exported_${today}.xlsx`, xName);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await xr.arrayBuffer()));
  const names = wb.worksheets.map((w) => w.name);
  check('XLSX tabs: Summary + 2026-04 + 2026-11 only (June, populated between, left out)', j(names.slice().sort()) === j(['2026-04', '2026-11', 'Summary']), j(names));
  for (const m of ['2026-04', '2026-11']) {
    const ws = wb.getWorksheet(m);
    const last = ws.getRow(ws.rowCount);
    check(`XLSX ${m} Total row equals the ledger month total (${ledgerTotals[m]})`, last.getCell(1).value === 'Total' && Math.abs(Number(last.getCell(4).value) - ledgerTotals[m]) < 0.005, j(last.values));
  }
  const novWs = wb.getWorksheet('2026-11');
  let voidMarked = false;
  let noteCell = null;
  novWs.eachRow((row) => {
    if (String(row.getCell(5).value || '').startsWith('VOID')) voidMarked = true;
    if (String(row.getCell(5).value || '').includes('Acme')) noteCell = row.getCell(5).value;
  });
  check('XLSX void row shown marked VOID', voidMarked);
  check('XLSX note with comma, quote and line break intact', noteCell && noteCell.includes(tricky), j(noteCell));
  const sumWs = wb.getWorksheet('Summary');
  const sumLast = sumWs.getRow(sumWs.rowCount);
  check('XLSX Summary grand total equals the two months\' ledger totals', Math.abs(Number(sumLast.getCell(4).value) - (ledgerTotals['2026-04'] + ledgerTotals['2026-11'])) < 0.005, j(sumLast.values));
  check('XLSX category cells use the label with the line', (() => { let ok = false; novWs.eachRow((r) => { if (String(r.getCell(3).value).includes('(line ')) ok = true; }); return ok; })());
  const xy = await fetch(`${BASE}/api/exports/xlsx?year=2026`, { headers: { Authorization: `Bearer ${T}` } });
  check(`XLSX whole year name QuickBucks_2026-01_to_2026-12_exported_${today}.xlsx`, (xy.headers.get('content-disposition') || '').includes(`QuickBucks_2026-01_to_2026-12_exported_${today}.xlsx`), xy.headers.get('content-disposition'));
  await xy.arrayBuffer();
  const xe = await api('/api/exports/xlsx?months=2025-01', { token: T });
  check('XLSX empty months -> 422 nothing_to_export', xe.status === 422 && xe.data.error === 'nothing_to_export', j(xe));
  const xi = await api('/api/exports/xlsx', { token: T });
  check('XLSX no period -> 400 invalid_period', xi.status === 400 && xi.data.error === 'invalid_period', j(xi));

  const cr = await fetch(`${BASE}/api/exports/ytd-csv`, { headers: { Authorization: `Bearer ${T}` } });
  const cName = (cr.headers.get('content-disposition') || '').match(/filename="([^"]+)"/)?.[1];
  const csv = await cr.text();
  check('CSV 200 text/csv', cr.status === 200 && cr.headers.get('content-type').startsWith('text/csv'), `${cr.status}`);
  check(`CSV file name QuickBucks_YTD_2026-01-01_to_${today}_exported_${today}.csv`, cName === `QuickBucks_YTD_2026-01-01_to_${today}_exported_${today}.csv`, cName);
  const recs = parseCsv(csv);
  check('CSV header row', j(recs[0]) === j(['Category', 'Schedule C line', 'Date', 'Vendor', 'Amount', 'Business purpose', 'Notes']), j(recs[0]));
  const grand = recs.find((r) => r[0] === 'Grand total');
  const ytdLedger = (await api('/api/ledger/summary', { token: T })).data.grand_total;
  check(`CSV grand total equals the ledger YTD total (${ytdLedger})`, grand && Math.abs(Number(grand[4]) - ytdLedger) < 0.005, j(grand));
  check('CSV void row left out', !recs.some((r) => r[3] === voidRow.vendor && r[2] === voidRow.date && Number(r[4]) === voidRow.amount));
  check('CSV a total line after each category; categories in R35 order', (() => {
    const order = cats.map((c) => c.name);
    const seen = [];
    for (let i = 1; i < recs.length; i++) {
      const r = recs[i];
      if (r[0].endsWith(' total') || r[0] === 'Grand total') continue;
      if (seen[seen.length - 1] !== r[0]) seen.push(r[0]);
    }
    const idx = seen.map((n) => order.indexOf(n));
    const totalsOk = seen.every((n) => recs.some((r) => r[0] === `${n} total`));
    return idx.every((v, i) => v >= 0 && (i === 0 || v > idx[i - 1])) && totalsOk;
  })());
  check('CSV note with comma, quote and line break stays one field on one record', recs.some((r) => r[6] === tricky && r.length === 7));
  check('CSV every record has 7 fields', recs.every((r) => r.length === 7), j(recs.find((r) => r.length !== 7)));

  // ── Second user sees nothing of the first ───────────────────────────────────
  const other = await signUp('int2');
  const O = other.token;
  check('ISOLATION other user: statement by id -> 404 not_found', (await api(`/api/statements/${A}`, { token: O })).status === 404);
  check('ISOLATION other user: Review row by id -> 404', (await api(`/api/review-rows/${refund.id}`, { token: O })).status === 404);
  check('ISOLATION other user: ledger row by id -> 404', (await api(`/api/ledger-rows/${zoomL}`, { token: O })).status === 404);
  check('ISOLATION other user: void someone else\'s row -> 404', (await api(`/api/ledger-rows/${zoomL}/void`, { token: O, method: 'POST', body: { reason: 'x' } })).status === 404);
  check('ISOLATION other user: lists empty (statements, review rows, rules, cards, audit, ledger)', (await api('/api/statements', { token: O })).data.statements.length === 0 && (await api('/api/review-rows', { token: O })).data.rows.length === 0 && (await api('/api/vendor-rules', { token: O })).data.rules.length === 0 && (await api('/api/cards', { token: O })).data.cards.length === 0 && (await api('/api/audit-log', { token: O })).data.entries.length === 0 && (await api('/api/ledger-rows?year=2026', { token: O })).data.rows.length === 0);
  check('ISOLATION other user: exports -> 422 nothing_to_export', (await api('/api/exports/xlsx?year=2026', { token: O })).status === 422 && (await api('/api/exports/ytd-csv', { token: O })).status === 422);
  const oSum = (await api('/api/ledger/summary', { token: O })).data;
  check('SUMMARY with no posted rows -> year null, empty lists, grand_total 0', oSum.year === null && oSum.years.length === 0 && oSum.grand_total === 0, j(oSum));
  const oUp = await upload(O, pdf('C09'), 'same_bytes_other_user.pdf');
  check('ISOLATION the same file uploaded by another user is a new statement (201)', oUp.status === 201, j(oUp));
  await api(`/api/statements/${oUp.data.id}/discard`, { token: O, method: 'POST', body: { reason: 'QA cleanup' } });

  console.log(`\nIntegration: ${passes}/${passes + failures} passed`);
  process.exit(failures === 0 ? 0 : 1);
}

// Minimal RFC 4180 parser: quoted fields, doubled quotes, CRLF records.
function parseCsv(text) {
  const out = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\r') continue;
    else if (ch === '\n') { row.push(f); out.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out;
}

main().catch((err) => {
  console.error(`FAIL  integration test crashed: ${err.stack || err.message}`);
  process.exit(1);
});
