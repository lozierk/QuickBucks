// npm run reset-demo  (node --env-file=.env scripts/reset-demo.js)
//
// Retires the demo account and creates a fresh one, so the seed statement can be
// uploaded again (decisions.md, "The demo reset retires the demo account").
//   - The active demo user's email becomes a "retired" address stamped with the date
//     and time in APP_TIME_ZONE. Its statements, rows and audit log are left alone.
//   - A fresh demo@example.com is created with the password from DEMO_USER_PASSWORD.
//   - No other account is touched, and nothing is deleted (R19).
//   - With no active demo user (an earlier reset stopped halfway), it just creates one (T3).
// Logs emails only, never the password.

import { pathToFileURL } from 'node:url';
import { supabaseServer } from '../lib/supabase-server.js';
import { DEMO_EMAIL, requireEnv, findUserByEmail, createDemoUser } from './demo-user.js';

// "20261221-153012" in APP_TIME_ZONE.
function stamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.APP_TIME_ZONE || 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`;
}

async function main() {
  requireEnv();
  const active = await findUserByEmail(DEMO_EMAIL);
  if (active) {
    const retired = `demo.retired-${stamp()}@example.com`;
    const { error } = await supabaseServer().auth.admin.updateUserById(active.id, { email: retired, email_confirm: true });
    if (error) throw new Error(`could not retire the demo user: ${error.message}`);
    console.log(`Retired the demo account: its email is now ${retired}. Its rows and audit log are untouched.`);
  } else {
    console.log(`No active ${DEMO_EMAIL} account found, so there is nothing to retire.`);
  }
  await createDemoUser();
  console.log(`Created a fresh demo user ${DEMO_EMAIL} (password from DEMO_USER_PASSWORD in .env).`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  });
}
