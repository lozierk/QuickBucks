// Checks that the eight environment names in docs/scope.md ("Build environment")
// are set, and that the two Supabase values name the same project.
// Run as: node --env-file=.env scripts/check-env.js
// It prints names and the words OK, match or mismatch. It never prints a value.

const NAMES = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SECRET_KEY',
  'DATABASE_URL',
  'ANTHROPIC_API_KEY',
  'NEXT_PUBLIC_SITE_URL',
  'APP_TIME_ZONE',
  'DEMO_USER_PASSWORD',
];

// The project ref is the first label of the Supabase URL's host.
function refFromSupabaseUrl(value) {
  try {
    const first = new URL(value).hostname.split('.')[0];
    return first || null;
  } catch {
    return null; // the error would carry the value, so it is dropped
  }
}

// In the Session pooler form the user name is "postgres.<project ref>".
function refFromDatabaseUrl(value) {
  try {
    const user = decodeURIComponent(new URL(value).username);
    const prefix = 'postgres.';
    if (!user.startsWith(prefix)) return null;
    return user.slice(prefix.length) || null;
  } catch {
    return null;
  }
}

function main() {
  const missing = NAMES.filter((name) => !(process.env[name] || '').trim());
  if (missing.length > 0) {
    console.log('MISSING: ' + missing.join(', '));
    return 1;
  }
  console.log('OK');

  const a = refFromSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const b = refFromDatabaseUrl(process.env.DATABASE_URL);
  if (a && b && a === b) {
    console.log('match');
    return 0;
  }
  console.log('mismatch');
  return 1;
}

let code = 1;
try {
  code = main();
} catch {
  console.log('mismatch');
}
process.exit(code);
