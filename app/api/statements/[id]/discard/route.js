// POST /api/statements/{id}/discard: set aside a statement with nothing posted (the note
// under R11, US-43). A status change, never a delete. One database function
// (qb_discard_statement): it locks the statement, rechecks that nothing has posted,
// writes the audit entry and sets the status in one transaction (L9).
import { route, json, readJson, rpcError, ApiError, isUuid } from '../../../../../lib/api/http.js';
import { statementRecord, notFound } from '../../../../../lib/api/statements.js';
import { supabaseServer } from '../../../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async ({ request, user, params }) => {
  const body = await readJson(request);
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason) throw new ApiError(400, 'reason_required', 'Add a one-line reason for discarding this statement.');
  if (!isUuid(params.id)) throw notFound();

  const { error } = await supabaseServer().rpc('qb_discard_statement', {
    p_user_id: user.id,
    p_who: user.email,
    p_statement_id: params.id,
    p_reason: reason,
  });
  if (error) {
    throw rpcError(error, {
      reason_required: [400, 'Add a one-line reason for discarding this statement.'],
      not_found: [404, 'No such statement.'],
      has_posted_rows: [409, "This statement has posted rows and can't be discarded."],
      already_discarded: [409, 'This statement is already discarded.'],
      reading_in_progress: [409, 'This statement is being read.'],
    });
  }
  return json(await statementRecord(user.id, params.id));
});
