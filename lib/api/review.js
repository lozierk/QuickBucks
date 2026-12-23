// Reading the Review queue in the ReviewRow shape of docs/api-contract.md.
// blocked_reasons come from the database (qb_review_rows_blocked), the same rule the
// posting functions use, so a read and a post never disagree. possibly_invented comes
// from the line check (R31) on the row's statement.

import { supabaseServer } from '../supabase-server.js';
import { ApiError, must, isUuid } from './http.js';
import { num, ts } from './format.js';
import { expireStaleReads, loadStatementContext, statementChecks, statementLine } from './statements.js';

export function rowNotFound() {
  return new ApiError(404, 'not_found', 'No such row.');
}

// The Review queue: live rows of ready statements (discarded statements' rows never
// show, US-43). Options: statementId (one statement), flagged (US-34), rowId (one row).
export async function listReviewRows(userId, { statementId = null, flagged = false } = {}) {
  await expireStaleReads(userId);
  const db = supabaseServer();
  let q = db.from('statements').select('*').eq('user_id', userId).eq('status', 'ready');
  if (statementId) q = q.eq('id', statementId);
  const statements = must(await q.order('created_at', { ascending: true }).order('id'), 'read statements');
  if (statements.length === 0) return [];

  const { byStatement } = await loadStatementContext(userId, statements.map((s) => s.id));
  const invented = new Set();
  const order = {};
  statements.forEach((st, i) => {
    order[st.id] = i;
    const checks = statementChecks(st, byStatement[st.id]);
    if (checks) checks.lines.possibly_invented_row_ids.forEach((id) => invented.add(id));
  });

  const rows = statements.flatMap((st) => byStatement[st.id].live);
  const blocked = await blockedReasons(userId, rows.map((r) => r.id));

  let out = rows.map((r) => reviewRowShape(r, { possiblyInvented: invented.has(r.id), blocked: blocked[r.id] || [] }));
  out.sort((a, b) => sortKey(a, order) < sortKey(b, order) ? -1 : 1);
  if (flagged) {
    out = out.filter(
      (r) =>
        r.possibly_invented ||
        r.blocked_reasons.includes('no_business_purpose') ||
        r.blocked_reasons.includes('waiting_on_card_question')
    );
  }
  return out;
}

// One live Review row, or 404 (another user's row, a deleted or posted row, or a
// row from a discarded statement).
export async function getReviewRow(userId, id) {
  if (!isUuid(id)) throw rowNotFound();
  const found = must(
    await supabaseServer()
      .from('review_rows')
      .select('statement_id')
      .eq('user_id', userId)
      .eq('id', id)
      .is('deleted_at', null)
      .is('posted_at', null)
      .maybeSingle(),
    'read review row'
  );
  if (!found) throw rowNotFound();
  const rows = await listReviewRows(userId, { statementId: found.statement_id });
  const row = rows.find((r) => r.id === id);
  if (!row) throw rowNotFound();
  return row;
}

async function blockedReasons(userId, ids) {
  const map = {};
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const data = must(
      await supabaseServer().rpc('qb_review_rows_blocked', { p_user_id: userId, p_row_ids: chunk }),
      'compute blocked reasons'
    );
    for (const r of data) map[r.id] = r.blocked_reasons || [];
  }
  return map;
}

// Statement, then page and line, with rows added by hand last.
function sortKey(r, order) {
  const pad = (n, w) => String(n).padStart(w, '0');
  const st = pad(order[r.statement_id] ?? 99999, 5);
  const hand = r.added_by_hand ? '1' : '0';
  const page = r.statement_line ? pad(r.statement_line.page, 5) : '99999';
  const line = r.statement_line ? pad(r.statement_line.line, 5) : '99999';
  return `${st}|${hand}|${hand === '1' ? r.created_at : ''}|${page}|${line}|${r.id}`;
}

export function reviewRowShape(r, { possiblyInvented = false, blocked = [] } = {}) {
  const o = r.original || {};
  return {
    id: r.id,
    statement_id: r.statement_id,
    statement_line: statementLine(r),
    added_by_hand: r.added_by_hand,
    date: r.date,
    amount: num(r.amount),
    direction: r.direction,
    statement_component: r.statement_component,
    vendor: r.vendor,
    category_id: r.category_id,
    category_source: r.category_source,
    category_changed_pending_choice: r.category_changed_pending_choice,
    rule_choice: r.rule_choice,
    business_purpose: r.business_purpose,
    exclusion: r.exclusion,
    finance_charge: r.finance_charge,
    finance_charge_kind: r.finance_charge_kind,
    differs_from_statement: r.differs_from_statement,
    possibly_invented: possiblyInvented,
    original: {
      date: o.date ?? null,
      amount: num(o.amount),
      direction: o.direction ?? null,
      vendor: o.vendor ?? null,
      category_id: o.category_id ?? null,
    },
    can_post: blocked.length === 0,
    blocked_reasons: blocked,
    created_at: ts(r.created_at),
    updated_at: ts(r.updated_at),
  };
}
