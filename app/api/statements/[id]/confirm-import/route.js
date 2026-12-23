// POST /api/statements/{id}/confirm-import: unlock posting on a statement whose figures
// don't match, or that nothing could verify, and log the decision (R29, US-11, D3).
// One database function (qb_confirm_import): it locks the statement, recomputes the
// figures, writes the audit entry and sets the confirmation in one transaction (S2).
import { route, json, readJson, rpcError, ApiError } from '../../../../../lib/api/http.js';
import { getStatement, statementRecord } from '../../../../../lib/api/statements.js';
import { supabaseServer } from '../../../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NOTHING = [409, "This statement's totals already match."];

export const POST = route(async ({ request, user, params }) => {
  const body = await readJson(request);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason) throw new ApiError(400, 'reason_required', 'Add a one-line reason for confirming this import.');

  // A statement that isn't ready comes back from qb_confirm_import as not_found (404).
  const st = await getStatement(user.id, params.id);

  const { error } = await supabaseServer().rpc('qb_confirm_import', {
    p_user_id: user.id,
    p_who: user.email,
    p_statement_id: st.id,
    p_reason: reason,
  });
  if (error) {
    throw rpcError(error, {
      reason_required: [400, 'Add a one-line reason for confirming this import.'],
      not_found: [404, 'No such statement.'],
      nothing_to_confirm: NOTHING,
    });
  }
  return json(await statementRecord(user.id, st.id));
});
