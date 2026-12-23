// QA supplement for US-05: the 160-row statement (C03) through the app, and a failed read.
// Run against the running app: node --env-file=.env tests/long-and-failed-read.mjs
// Uses its own fresh qa-test user (signed up with the publishable key, random password in memory).
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { api, upload } from './helpers.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const check = (name, ok, detail = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -- ${detail}` : ''}`); };

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const email = `qa-test-long-${Date.now()}@example.com`;
const { data, error } = await sb.auth.signUp({ email, password: randomBytes(18).toString('base64url') });
if (error || !data.session) { console.log(`FAIL  sign up: ${error && error.message}`); process.exit(1); }
const T = data.session.access_token;

// C03: 160 rows, 6+ pages.
const up = await upload(T, fs.readFileSync(path.join(ROOT, 'evals/cases/C03/statement.pdf')), 'long_statement_c03.pdf');
const t0 = Date.now();
const ex = await api(`/api/statements/${up.data.id}/extract`, { token: T, method: 'POST' });
const st = (await api(`/api/statements/${up.data.id}`, { token: T })).data;
const rows = (await api(`/api/review-rows?statement_id=${up.data.id}`, { token: T })).data.rows;
check(`C03 through the app: ${ex.status}, status ${st.status}, ${rows.length} Review rows, pages ${st.progress && st.progress.pages_total}, R29 ${st.checks && st.checks.summary.status}, R31 ${st.checks && st.checks.lines.status} (${Math.round((Date.now() - t0) / 1000)}s)`, ex.status === 200 && rows.length === 160 && st.checks.summary.status === 'match');

// A valid PDF that is not a card statement: the read must fail visibly, with no rows saved.
const junk = await upload(T, fs.readFileSync(path.join(ROOT, 'tests/fixtures/not-a-card-statement.pdf')), 'newsletter.pdf');
const jx = await api(`/api/statements/${junk.data.id}/extract`, { token: T, method: 'POST' });
const js = (await api(`/api/statements/${junk.data.id}`, { token: T })).data;
const jr = (await api(`/api/review-rows?statement_id=${junk.data.id}`, { token: T })).data.rows;
console.log(`      extract answered ${jx.status} ${jx.data.error}: ${jx.data.message}`);
check('non-statement PDF: 502 reading_failed, status failed, error names the file, no rows', jx.status === 502 && jx.data.error === 'reading_failed' && js.status === 'failed' && js.error_code === 'reading_failed' && /newsletter\.pdf/.test(js.error || '') && jr.length === 0, JSON.stringify([js.status, js.error_code, js.error]));
const list = (await api('/api/statements', { token: T })).data.statements.find((s) => s.id === junk.data.id);
check('failed statement listed by GET /api/statements with its error (for the list above the queue)', list && list.status === 'failed' && list.error === js.error);
const dis = await api(`/api/statements/${junk.data.id}/discard`, { token: T, method: 'POST', body: { reason: 'Not a card statement' } });
check('failed statement can be discarded', dis.status === 200 && dis.data.status === 'discarded', JSON.stringify(dis.data).slice(0, 200));
console.log(fails === 0 ? 'SUPPLEMENT: PASS' : `SUPPLEMENT: FAIL (${fails})`);
process.exit(fails ? 1 : 0);
