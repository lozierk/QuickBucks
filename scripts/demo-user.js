// Shared by scripts/seed.js and scripts/reset-demo.js: the demo user's email, the
// environment check, and a lookup of a user by email through the admin API.
// The demo password comes from DEMO_USER_PASSWORD and is never printed, logged or stored
// anywhere by these scripts (K4).

import { supabaseServer } from '../lib/supabase-server.js';

export const DEMO_EMAIL = 'demo@example.com';

// Exits with the kit's message when a name the script needs is missing.
export function requireEnv({ needDatabase = false } = {}) {
  const names = ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY', ...(needDatabase ? ['DATABASE_URL'] : [])];
  if (names.some((n) => !(process.env[n] || '').trim())) {
    console.error('ERROR: .env is missing or incomplete. Copy .env.example to .env and fill in your Supabase credentials.');
    process.exit(1);
  }
  if (!(process.env.DEMO_USER_PASSWORD || '').trim()) {
    console.error('ERROR: DEMO_USER_PASSWORD is not set in .env.');
    process.exit(1);
  }
}

// The auth user with this exact email (case-insensitive), or null.
export async function findUserByEmail(email) {
  const admin = supabaseServer().auth.admin;
  const want = email.toLowerCase();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`could not list users: ${error.message}`);
    const hit = data.users.find((u) => (u.email || '').toLowerCase() === want);
    if (hit) return hit;
    if (data.users.length < 1000) return null;
  }
}

// Creates the demo user, confirmed, with the password from DEMO_USER_PASSWORD.
export async function createDemoUser() {
  const { data, error } = await supabaseServer().auth.admin.createUser({
    email: DEMO_EMAIL,
    password: process.env.DEMO_USER_PASSWORD,
    email_confirm: true,
  });
  if (error) throw new Error(`could not create the demo user: ${error.message}`);
  return data.user;
}
