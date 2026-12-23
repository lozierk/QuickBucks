// POST /api/review-rows/{id}/post: post one ready row to the ledger with its link to the
// statement and line (R5, R8, R10, R12, US-16). One database function
// (qb_post_review_row): it locks the statement, rechecks the row and the totals inside
// the transaction, settles the rule choice, and writes the ledger row (L9, D8).
import { route, json, must, rpcError, ApiError, isUuid } from '../../../../../lib/api/http.js';
import { rowNotFound } from '../../../../../lib/api/review.js';
import { LEDGER_SELECT, ledgerRowShape } from '../../../../../lib/api/ledger.js';
import { supabaseServer } from '../../../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async ({ user, params }) => {
  if (!isUuid(params.id)) throw rowNotFound();
  const db = supabaseServer();
  const { data, error } = await db.rpc('qb_post_review_row', { p_user_id: user.id, p_row_id: params.id });
  if (error) throw rpcError(error, { not_found: [404, 'No such row.'] });
  if (!data.posted) {
    throw new ApiError(422, 'not_ready', "This row can't post yet.", { blocked_reasons: data.blocked_reasons || [] });
  }
  const row = must(
    await db.from('ledger_rows').select(LEDGER_SELECT).eq('user_id', user.id).eq('id', data.ledger_row_id).single(),
    'read posted row'
  );
  return json(ledgerRowShape(row), 201);
});
