// POST /api/ledger-rows/{id}/void: void a posted row. It stays visible, leaves every
// total, and the void is logged (R22, US-24). One database function
// (qb_void_ledger_row) locks the row and refuses one already void (L9, D8).
import { route, json, readJson, rpcError, ApiError, isUuid } from '../../../../../lib/api/http.js';
import { ledgerRowWithHistory, ledgerNotFound } from '../../../../../lib/api/ledger.js';
import { supabaseServer } from '../../../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REASON = [400, 'Add a one-line reason for voiding this row.'];

export const POST = route(async ({ request, user, params }) => {
  const b = await readJson(request);
  const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
  if (!reason) throw new ApiError(REASON[0], 'reason_required', REASON[1]);
  if (!isUuid(params.id)) throw ledgerNotFound();

  const { error } = await supabaseServer().rpc('qb_void_ledger_row', {
    p_user_id: user.id,
    p_who: user.email,
    p_row_id: params.id,
    p_reason: reason,
  });
  if (error) {
    throw rpcError(error, {
      reason_required: REASON,
      not_found: [404, 'No such row.'],
      already_void: [409, 'This row is already void.'],
    });
  }
  return json(await ledgerRowWithHistory(user.id, params.id));
});
