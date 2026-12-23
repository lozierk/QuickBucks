// npm run seed  (node --env-file=.env scripts/seed.js)
//
// Applies any pending migration, then creates the demo user, demo@example.com, with the
// password from DEMO_USER_PASSWORD, and nothing else: no statement, no Review rows, no
// ledger rows (R28). The demo statement is evals/cases/C09/statement.pdf, which the user
// uploads; the seed keeps no copy of its own. Safe to run again: an existing demo user
// is left as it is. Logs the email only, never the password.

import { pathToFileURL } from 'node:url';
import { migrate } from './migrate.js';
import { DEMO_EMAIL, requireEnv, findUserByEmail, createDemoUser } from './demo-user.js';

async function main() {
  requireEnv({ needDatabase: true });
  await migrate();
  const existing = await findUserByEmail(DEMO_EMAIL);
  if (existing) {
    console.log(`Demo user ${DEMO_EMAIL} already exists. Nothing changed.`);
  } else {
    await createDemoUser();
    console.log(`Created demo user ${DEMO_EMAIL} (password from DEMO_USER_PASSWORD in .env).`);
  }
  console.log('Demo statement to upload: evals/cases/C09/statement.pdf');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  });
}
