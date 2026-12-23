// The server's Supabase client. It uses the secret key, so it bypasses row-level
// security: every query that uses it must filter by user_id itself (L8).
// Server only: route handlers and scripts. Never import this from a page or component,
// and never send the key to the browser.

import { createClient } from '@supabase/supabase-js';

let client = null;

export function supabaseServer() {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) {
      throw new Error('NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is not set.');
    }
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}
