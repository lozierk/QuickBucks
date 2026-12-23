// POST /api/review-rows/post-ready: post every ready row at once and report the ones
// skipped (US-32). One database function (qb_post_ready) locks each statement and posts
// row by row by the same rules as a single post (D8).
import { route, json, must, readJson, rpcError, ApiError, isUuid } from '../../../../lib/api/http.js';
import { supabaseServer } from '../../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async ({ request, user }) => {
  const body = await readJson(request);
  const statementId = body.statement_id ?? null;
  const db = supabaseServer();
  if (statementId !== null) {
    const found = isUuid(statementId)
      ? must(await db.from('statements').select('id').eq('user_id', user.id).eq('id', statementId).maybeSingle(), 'read statement')
      : null;
    if (!found) throw new ApiError(404, 'not_found', 'No such statement.');
  }
  const { data, error } = await db.rpc('qb_post_ready', { p_user_id: user.id, p_statement_id: statementId });
  if (error) throw rpcError(error, { not_found: [404, 'No such row.'] });
  return json({ posted: data.posted, posted_row_ids: data.posted_row_ids, skipped: data.skipped });
});
