// Reading statements and building the Statement record of docs/api-contract.md.
// `checks` is recomputed from the statement's current rows on every read (US-11),
// with the same code the extraction uses (lib/extraction/checks.js).

import { supabaseServer } from '../supabase-server.js';
import { checkSummary, checkLines } from '../extraction/checks.js';
import { ApiError, must, isUuid } from './http.js';
import { num, ts, selectAll } from './format.js';

export const STALE_MINUTES = 10;

// L10: a read that started more than 10 minutes ago counts as failed. Every endpoint
// that meets one saves it as failed first. The update only touches reads still at
// "reading" with an old attempt, so a fresh attempt is never overwritten.
export async function expireStaleReads(userId) {
  const cutoff = new Date(Date.now() - STALE_MINUTES * 60 * 1000).toISOString();
  must(
    await supabaseServer()
      .from('statements')
      .update({
        status: 'failed',
        error_code: 'reading_interrupted',
        error: 'Reading was interrupted. Try again.',
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .eq('status', 'reading')
      .lt('attempt_started_at', cutoff),
    'expire stale reads'
  );
}

// One statement of this user's, after the stale-read check. 404 if absent or not theirs.
export async function getStatement(userId, id) {
  if (!isUuid(id)) throw notFound();
  await expireStaleReads(userId);
  const data = must(
    await supabaseServer().from('statements').select('*').eq('user_id', userId).eq('id', id).maybeSingle(),
    'read statement'
  );
  if (!data) throw notFound();
  return data;
}

export function notFound() {
  return new ApiError(404, 'not_found', 'No such statement.');
}

// Everything a Statement record needs besides the statement row itself:
// its Review rows (live and deleted), its posted rows and the user's card answers.
export async function loadStatementContext(userId, statementIds) {
  const db = supabaseServer();
  const ids = statementIds.length ? statementIds : ['00000000-0000-0000-0000-000000000000'];
  const [reviewRows, postedRows, cards] = await Promise.all([
    selectAll(
      () => db.from('review_rows').select('*').eq('user_id', userId).in('statement_id', ids).is('posted_at', null).order('id'),
      'read review rows'
    ),
    selectAll(
      () =>
        db
          .from('ledger_rows')
          .select('id, statement_id, statement_page, statement_line_no, date, amount_at_posting, statement_component')
          .eq('user_id', userId)
          .in('statement_id', ids)
          .order('id'),
      'read posted rows'
    ),
    db.from('cards').select('last4, finance_charge_answer').eq('user_id', userId),
  ]);
  const answers = {};
  for (const c of must(cards, 'read cards')) answers[c.last4] = c.finance_charge_answer;

  const byStatement = {};
  for (const id of statementIds) byStatement[id] = { live: [], deleted: [], posted: [] };
  for (const r of reviewRows) {
    const bucket = byStatement[r.statement_id];
    if (!bucket) continue;
    (r.deleted_at ? bucket.deleted : bucket.live).push(r);
  }
  for (const l of postedRows) {
    if (byStatement[l.statement_id]) byStatement[l.statement_id].posted.push(l);
  }
  return { byStatement, answers };
}

// Statement.checks, or null for a statement that was never read.
// R29 counts live Review rows at their current amount and posted rows at
// amount_at_posting, void ones included; deleted rows don't count. R31 matches by
// page and line first, then by content (checkLines).
export function statementChecks(st, { live, posted }) {
  if (!st.card_last4 && !st.printed_summary) return null;
  const summaryRows = [
    ...live.map((r) => ({ statement_component: r.statement_component, amount: num(r.amount) })),
    ...posted.map((l) => ({ statement_component: l.statement_component, amount: num(l.amount_at_posting) })),
  ];
  const lineRows = [
    ...live.map((r) => ({ id: r.id, page: r.statement_page, line: r.statement_line_no, date: r.date, amount: num(r.amount) })),
    ...posted.map((l) => ({
      id: `posted:${l.id}`,
      page: l.statement_page,
      line: l.statement_line_no,
      date: l.date,
      amount: num(l.amount_at_posting),
    })),
  ];
  const lines = checkLines(st.statement_lines || null, lineRows);
  // Only rows still in Review can be acted on, so only their ids are listed.
  lines.possibly_invented_row_ids = lines.possibly_invented_row_ids.filter((id) => !String(id).startsWith('posted:'));
  const summary = checkSummary(st.printed_summary, summaryRows, {
    unverified: Boolean(st.unverified),
    confirmed_at: ts(st.summary_confirmed_at),
  });
  return { unverified: Boolean(st.unverified), summary, lines };
}

function common(st, ctx, answers) {
  const answer = st.card_last4 ? (answers[st.card_last4] ?? null) : null;
  return {
    card: st.card_last4 ? { last4: st.card_last4, finance_charge_answer: answer } : null,
    needs_card_answer: Boolean(st.card_last4) && answer === null && st.status !== 'discarded',
    row_counts: {
      in_review: ctx.live.filter((r) => !r.exclusion).length,
      posted: ctx.posted.length,
      deleted: ctx.deleted.length,
      excluded: ctx.live.filter((r) => r.exclusion).length,
    },
    attempt: st.attempt_id ? { id: st.attempt_id, started_at: ts(st.attempt_started_at) } : null,
  };
}

// The full Statement record.
export function fullStatement(st, ctx, answers) {
  const c = common(st, ctx, answers);
  return {
    id: st.id,
    file_name: st.file_name,
    file_hash: st.file_hash,
    status: st.status,
    progress: st.progress || null,
    error: st.error || null,
    error_code: st.error_code || null,
    attempt: c.attempt,
    issuer: st.issuer || null,
    card: c.card,
    needs_card_answer: c.needs_card_answer,
    period_start: st.period_start || null,
    period_end: st.period_end || null,
    row_counts: c.row_counts,
    checks: statementChecks(st, ctx),
    deleted_rows: ctx.deleted
      .slice()
      .sort((a, b) => String(a.deleted_at).localeCompare(String(b.deleted_at)))
      .map((r) => ({
        id: r.id,
        deleted_at: ts(r.deleted_at),
        statement_line: statementLine(r),
        date: r.original.date,
        amount: num(r.original.amount),
        direction: r.original.direction,
        vendor: r.original.vendor,
        category_id: r.original.category_id ?? null,
      })),
    created_at: ts(st.created_at),
  };
}

// The short form used by GET /api/statements.
export function shortStatement(st, ctx, answers) {
  const c = common(st, ctx, answers);
  const checks = statementChecks(st, ctx);
  return {
    id: st.id,
    file_name: st.file_name,
    status: st.status,
    error: st.error || null,
    error_code: st.error_code || null,
    attempt: c.attempt,
    card: c.card,
    needs_card_answer: c.needs_card_answer,
    period_start: st.period_start || null,
    period_end: st.period_end || null,
    row_counts: c.row_counts,
    summary_check_status: checks ? checks.summary.status : null,
    line_check_status: checks ? checks.lines.status : null,
    created_at: ts(st.created_at),
  };
}

export function statementLine(r) {
  if (r.statement_page == null || r.statement_line_no == null) return null;
  return { page: r.statement_page, line: r.statement_line_no, raw_description: r.raw_description };
}

// Reads one statement and returns its full record.
export async function statementRecord(userId, id) {
  const st = await getStatement(userId, id);
  const { byStatement, answers } = await loadStatementContext(userId, [st.id]);
  return fullStatement(st, byStatement[st.id], answers);
}
