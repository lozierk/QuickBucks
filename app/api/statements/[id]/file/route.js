// GET /api/statements/{id}/file: a 10-minute signed link to the original PDF (R12, US-16).
import { route, json } from '../../../../../lib/api/http.js';
import { getStatement, notFound } from '../../../../../lib/api/statements.js';
import { supabaseServer } from '../../../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TEN_MINUTES = 600;

export const GET = route(async ({ user, params }) => {
  const st = await getStatement(user.id, params.id);
  if (!st.storage_path) throw notFound();
  const { data, error } = await supabaseServer().storage.from('statements').createSignedUrl(st.storage_path, TEN_MINUTES);
  if (error) throw new Error(`signed url failed: ${error.message}`);
  const expires = new Date(Date.now() + TEN_MINUTES * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return json({ url: data.signedUrl, expires_at: expires });
});
