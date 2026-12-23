// Applies the SQL files in migrations/ over DATABASE_URL, in order.
// Run: npm run migrate   (node --env-file=.env scripts/migrate.js)
//
// - Each file NNN_name.sql records version NNN in schema_version. A file whose
//   version is already there is skipped, so a second run changes nothing.
// - Before applying anything it lists the tables in the public schema. If it finds
//   one this migration did not create, it stops, names it, and changes nothing.
// - Afterwards it reads schema_version back through the app's own Supabase client,
//   to prove the migration landed in the project the app reads (P3).
// It never prints a connection string, a key or a password.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { supabaseServer } from '../lib/supabase-server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'migrations');
const OUR_TABLES = ['schema_version', 'cards', 'statements', 'review_rows', 'vendor_rules', 'ledger_rows', 'audit_log'];

export async function migrate({ log = console.log } = {}) {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Find it in Supabase: Settings -> Database -> Connection string -> URI ' +
        '(Session mode, port 5432), and put it in .env.'
    );
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows: tables } = await client.query(
      "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1"
    );
    const unknown = tables.map((t) => t.table_name).filter((name) => !OUR_TABLES.includes(name));
    if (unknown.length > 0) {
      throw new Error(`The public schema holds tables this migration did not create: ${unknown.join(', ')}. Nothing was changed.`);
    }

    let applied = new Set();
    if (tables.some((t) => t.table_name === 'schema_version')) {
      const { rows } = await client.query('select version from public.schema_version');
      applied = new Set(rows.map((r) => r.version));
    }

    const files = fs.readdirSync(MIGRATIONS).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    let ran = 0;
    for (const file of files) {
      const version = parseInt(file, 10);
      if (applied.has(version)) {
        log(`skip   ${file} (version ${version} already applied)`);
        continue;
      }
      const sql = fs.readFileSync(path.join(MIGRATIONS, file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('commit');
      } catch (err) {
        await client.query('rollback');
        throw new Error(`${file} failed and was rolled back: ${err.message}`);
      }
      log(`apply  ${file}`);
      ran += 1;
    }
    if (ran === 0) log('Nothing to apply: the schema is up to date.');
    return { ran };
  } finally {
    await client.end();
  }
}

// Reads schema_version through the app's client (the Supabase REST API with the
// secret key). The API reloads its schema cache after a migration, so this retries briefly.
export async function readSchemaVersion() {
  const supabase = supabaseServer();
  let last = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const { data, error } = await supabase.from('schema_version').select('version, name').order('version', { ascending: false }).limit(1);
    if (!error && data && data.length) return data[0];
    last = error ? error.message : 'no rows';
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`could not read schema_version through the app's client: ${last}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
    console.error('ERROR: .env is missing or incomplete. Copy .env.example to .env and fill in your Supabase credentials.');
    process.exit(1);
  }
  try {
    await migrate();
    const v = await readSchemaVersion();
    console.log(`schema_version read back through the app's client: ${v.version} (${v.name})`);
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
}
