// GET /api/vendor-rules: the user's vendor rules, Varies vendors included (R8-R10, R37).
// Read-only: rules change only through Review choices and posting.
import { route, json } from '../../../lib/api/http.js';
import { ts, selectAll } from '../../../lib/api/format.js';
import { supabaseServer } from '../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user }) => {
  const rules = await selectAll(
    () =>
      supabaseServer()
        .from('vendor_rules')
        .select('id, vendor, vendor_key, category_id, varies, updated_at')
        .eq('user_id', user.id)
        .order('vendor_key')
        .order('id'),
    'read vendor rules'
  );
  return json({ rules: rules.map((r) => ({ ...r, updated_at: ts(r.updated_at) })) });
});
