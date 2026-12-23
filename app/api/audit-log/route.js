// GET /api/audit-log: audit-log entries for a row's history or a statement's
// confirmation or discard (R18, R20). Read-only: entries are written only by the
// database functions behind edit, void, confirm-import and discard. Every write method
// on this path returns 405, and the database itself refuses UPDATE, DELETE and
// TRUNCATE (R19).
import { route, json, methodNotAllowed, isUuid } from '../../../lib/api/http.js';
import { selectAll } from '../../../lib/api/format.js';
import { auditEntryShape } from '../../../lib/api/ledger.js';
import { supabaseServer } from '../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user, url }) => {
  const ledgerRowId = url.searchParams.get('ledger_row_id');
  const statementId = url.searchParams.get('statement_id');
  if ((ledgerRowId && !isUuid(ledgerRowId)) || (statementId && !isUuid(statementId))) return json({ entries: [] });

  // A row's or a statement's entries read oldest first, like a history; all entries newest first.
  const filtered = Boolean(ledgerRowId || statementId);
  const entries = await selectAll(() => {
    let q = supabaseServer().from('audit_log').select('*').eq('user_id', user.id);
    if (ledgerRowId) q = q.eq('ledger_row_id', ledgerRowId);
    if (statementId) q = q.eq('statement_id', statementId);
    return q.order('created_at', { ascending: filtered }).order('id', { ascending: filtered });
  }, 'read audit log');
  return json({ entries: entries.map(auditEntryShape) });
});

const READ_ONLY = 'The audit log is read-only.';
export const POST = methodNotAllowed(READ_ONLY);
export const PUT = methodNotAllowed(READ_ONLY);
export const PATCH = methodNotAllowed(READ_ONLY);
export const DELETE = methodNotAllowed(READ_ONLY);
