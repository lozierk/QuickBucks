// Shared by the QA pass 2 scripts (tests/pass2-*.mjs). Makes a qa-test-* user whose random
// password stays in memory, signs it in through the real /login form, and prints PASS/FAIL lines.
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { supabaseServer } from '../lib/supabase-server.js';

export const BASE = 'http://localhost:3000';

export { checker } from './pass2-checks.mjs';

export async function newUser(label) {
  const email = `qa-test-${label}-${Date.now()}-${randomBytes(3).toString('hex')}@example.com`;
  const password = randomBytes(18).toString('base64url');
  const made = await supabaseServer().auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw new Error(`could not create ${email}: ${made.error.message}`);
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`could not sign in ${email}: ${error.message}`);
  console.log(`USER  ${email}`);
  const signInUi = async (page) => {
    await page.goto(`${BASE}/login`);
    await page.getByTestId('email-input').fill(email);
    await page.getByTestId('password-input').fill(password);
    await page.getByTestId('login-button').click();
    await page.waitForURL('**/review', { timeout: 60000 });
    await page.getByTestId('logout-button').waitFor({ timeout: 30000 });
  };
  return { email, userId: made.data.user.id, token: data.session.access_token, signInUi };
}

// Every main-frame URL a page visits, to show whether /login was ever reached.
export function trackUrls(page) {
  const urls = [];
  page.on('framenavigated', (f) => f === page.mainFrame() && urls.push(f.url().replace(BASE, '')));
  return urls;
}
