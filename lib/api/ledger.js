// Reading posted rows in the LedgerRow shape of docs/api-contract.md, a row's
// history, and the totals. Every sum is done in integer cents; void rows are listed
// but left out of every total (R22).

import { supabaseServer } from '../supabase-server.js';
import { ApiError, must, isUuid } from './http.js';
import { cents, money, num, ts, selectAll, nextMonthStart } from './format.js';
import { statementLine } from './statements.js';

export const LEDGER_SELECT = '*, statement:statements(id, card_last4, period_start, period_end, file_name)';

export function ledgerNotFound() {
  return new ApiError(404, 'not_found', 'No such row.');
}

export function ledgerRowShape(l) {
  return {
    id: l.id,
    source: l.source,
    statement: l.statement
      ? {
          id: l.statement.id,
          card_last4: l.statement.card_last4,
          period_start: l.statement.period_start,
          period_end: l.statement.period_end,
          file_name: l.statement.file_name,
        }
      : null,
    statement_line: statementLine(l),
    added_by_hand: l.added_by_hand,
    date: l.date,
    amount: num(l.amount),
    direction: l.direction,
    statement_component: l.statement_component,
    vendor: l.vendor,
    category_id: l.category_id,
    business_purpose: l.business_purpose,
    notes: l.notes,
    amount_at_posting: num(l.amount_at_posting),
    differs_from_statement: l.differs_from_statement,
    void: l.void,
    voided_at: ts(l.voided_at),
    posted_at: ts(l.posted_at),
    updated_at: ts(l.updated_at),
  };
}

export function auditEntryShape(e) {
  return {
    id: e.id,
    created_at: ts(e.created_at),
    who: e.who,
    action: e.action,
    ledger_row_id: e.ledger_row_id,
    statement_id: e.statement_id,
    field: e.field,
    old_value: e.old_value,
    new_value: e.new_value,
    reason: e.reason,
    details: e.details ?? null,
  };
}

// A posted row with its history, oldest first: the body of GET /api/ledger-rows/{id}.
export async function ledgerRowWithHistory(userId, id) {
  if (!isUuid(id)) throw ledgerNotFound();
  const db = supabaseServer();
  const row = must(await db.from('ledger_rows').select(LEDGER_SELECT).eq('user_id', userId).eq('id', id).maybeSingle(), 'read ledger row');
  if (!row) throw ledgerNotFound();
  const history = must(
    await db
      .from('audit_log')
      .select('*')
      .eq('user_id', userId)
      .eq('ledger_row_id', id)
      .order('created_at', { ascending: true })
      .order('id'),
    'read history'
  );
  return { row: ledgerRowShape(row), history: history.map(auditEntryShape) };
}

// Posted rows whose date falls in any of the given months (YYYY-MM), sorted by date,
// then posting time. Only those months are queried.
export async function ledgerRowsForMonths(userId, months, { categoryId = null, includeVoid = true, columns = LEDGER_SELECT } = {}) {
  if (months.length === 0) return [];
  const ranges = months.map((m) => `and(date.gte.${m}-01,date.lt.${nextMonthStart(m)})`).join(',');
  return selectAll(() => {
    let q = supabaseServer().from('ledger_rows').select(columns).eq('user_id', userId).or(ranges);
    if (categoryId) q = q.eq('category_id', categoryId);
    if (!includeVoid) q = q.eq('void', false);
    return q.order('date').order('posted_at').order('id');
  }, 'read ledger rows');
}

// Posted rows dated within [from, to] inclusive.
export async function ledgerRowsBetween(userId, from, to, { categoryId = null, includeVoid = true, columns = LEDGER_SELECT } = {}) {
  return selectAll(() => {
    let q = supabaseServer().from('ledger_rows').select(columns).eq('user_id', userId).gte('date', from).lte('date', to);
    if (categoryId) q = q.eq('category_id', categoryId);
    if (!includeVoid) q = q.eq('void', false);
    return q.order('date').order('posted_at').order('id');
  }, 'read ledger rows');
}

// Every year that has posted rows (void or not), newest first.
export async function ledgerYears(userId) {
  const rows = await selectAll(
    () => supabaseServer().from('ledger_rows').select('date').eq('user_id', userId).order('date', { ascending: false }).order('id'),
    'read ledger years'
  );
  return [...new Set(rows.map((r) => Number(String(r.date).slice(0, 4))))].sort((a, b) => b - a);
}

// The sum of the non-void rows' amounts, in cents.
export function totalCents(rows) {
  return rows.filter((r) => !r.void).reduce((acc, r) => acc + cents(r.amount), 0);
}

export { money };
