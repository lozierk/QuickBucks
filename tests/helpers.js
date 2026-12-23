// Shared by the API tests in tests/. Each test signs in as its own qa-test-* user
// (L32 as amended), made through the admin API with a random password that is kept
// in memory only and never printed. The app must already be running: set
// TEST_BASE_URL, or it uses NEXT_PUBLIC_SITE_URL, then http://localhost:3000.
// Run: npm test   (node --env-file=.env --test "tests/**/*.test.js")

import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { supabaseServer } from '../lib/supabase-server.js';

export const BASE = (process.env.TEST_BASE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');

// Creates a confirmed qa-test user and returns { email, token }.
export async function qaUser(label = 'api') {
  const email = `qa-test-${label}-${Date.now()}-${randomBytes(3).toString('hex')}@example.com`;
  const password = randomBytes(18).toString('base64url');
  const { error } = await supabaseServer().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`could not create ${email}: ${error.message}`);
  const browser = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: signInError } = await browser.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`could not sign in ${email}: ${signInError.message}`);
  return { email, token: data.session.access_token };
}

// fetch against the app, with the Bearer token when one is given.
export async function api(path, { token, method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data, headers: res.headers };
}

// Uploads a PDF file's bytes as multipart/form-data.
export async function upload(token, bytes, fileName) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'application/pdf' }), fileName);
  return api('/api/statements', { token, method: 'POST', form });
}
