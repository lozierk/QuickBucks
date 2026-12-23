// Proves the database itself refuses to change the audit log (R19, US-21, S13, S14).
// Run: npm run check-audit-log   (node --env-file=.env scripts/check-audit-log.js)
//
// The test needs an entry that exists, because an UPDATE or DELETE that matches no
// row proves nothing. So, inside one outer transaction, it inserts a made-up user and
// a made-up audit entry with a known id. Then it tries UPDATE, DELETE and TRUNCATE,
// each in its own sub-transaction (a savepoint) that is rolled back whatever happens,
// and after each one reads the entry back and confirms it is present and unchanged.
// It tries each one twice: as the connecting role (a direct database session) and as
// service_role (the role the secret key uses). At the end the outer transaction is
// rolled back, so nothing is left behind: no user and no audit entry.

import crypto from 'node:crypto';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('ERROR: .env is missing or incomplete. Copy .env.example to .env and fill in your Supabase credentials.');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const userId = crypto.randomUUID();
const entryId = crypto.randomUUID();
const ATTEMPTS = [
  ['UPDATE', `update public.audit_log set reason = 'tampered', new_value = 'x' where id = '${entryId}'`],
  ['DELETE', `delete from public.audit_log where id = '${entryId}'`],
  ['TRUNCATE', 'truncate public.audit_log'],
];

let failures = 0;
const report = (ok, text) => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${text}`);
};

async function readEntry() {
  const { rows } = await client.query('select * from public.audit_log where id = $1', [entryId]);
  return rows[0] ? JSON.stringify(rows[0]) : null;
}

await client.connect();
try {
  await client.query('begin');
  await client.query(
    `insert into auth.users (id, email, aud, role, created_at, updated_at)
     values ($1, $2, 'authenticated', 'authenticated', now(), now())`,
    [userId, `audit-check-${userId.slice(0, 8)}@example.com`]
  );
  await client.query(
    `insert into public.audit_log (id, user_id, who, action, field, old_value, new_value, reason)
     values ($1, $2, 'audit-check@example.com', 'edit', 'category_id', 'office_expense', 'supplies', 'Made-up entry for the R19 refusal test')`,
    [entryId, userId]
  );
  const original = await readEntry();
  report(original !== null, 'made-up audit entry inserted (inside the outer transaction)');

  for (const role of [null, 'service_role']) {
    for (const [op, sql] of ATTEMPTS) {
      const who = role ? `as ${role}` : 'as the connecting role';
      await client.query('savepoint attempt');
      // A failed role switch is a failed check, never a refusal.
      let switched = true;
      let switchError = '';
      if (role) {
        try {
          await client.query(`set local role ${role}`);
        } catch (err) {
          switched = false;
          switchError = err.message;
        }
      }
      let refused = false;
      let message = '';
      if (switched) {
        try {
          await client.query(sql);
        } catch (err) {
          // A refusal counts only with SQLSTATE 42501 (insufficient privilege). For the
          // connecting role the message must also show that the append-only trigger fired.
          refused = err.code === '42501' && (role !== null || err.message.includes('append-only'));
          message = `${err.code} ${err.message}`;
        }
      }
      await client.query('rollback to savepoint attempt'); // rolled back whatever happened
      await client.query('reset role');
      const after = await readEntry();
      if (!switched) {
        report(false, `${op} ${who}: could not switch role (${switchError}), so the attempt did not run`);
      } else {
        report(refused, `${op} ${who} refused${message ? `: ${message}` : ' (no error: the statement ran)'}`);
      }
      report(after === original, `entry present and unchanged after the ${op} attempt ${who}`);
    }
  }
} finally {
  await client.query('rollback').catch(() => {});
  await client.end();
}

console.log(failures === 0 ? 'R19 refusal test: PASS' : `R19 refusal test: FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
