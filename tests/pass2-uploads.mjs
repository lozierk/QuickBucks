// QA pass 2, PAID model calls: US-14 c7 and US-16 c3. Uploads C01, C06 and C08 (all have a
// Starbucks row) through the real file input as one new qa-test user, and logs every upload.
// Every step is done in the browser unless its line says API.
// Run against the running app: node --env-file=.env tests/pass2-uploads.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { api } from './helpers.js';
import { checker, newUser } from './pass2-helpers.mjs';
import { BASE } from './pass2-helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const t = checker();
const user = await newUser('p2upload');
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
const tid = (id) => page.getByTestId(id);
page.on('response', (r) => {
  if (r.request().method() === 'POST' && /\/api\/statements(\/[^/]+\/extract)?$/.test(r.url())) console.log(`      ${r.request().method()} ${r.url().replace(BASE, '')} -> ${r.status()}`);
});

let uploads = 0;
// Uploads one case and returns its statement id once its rows are on screen.
async function uploadCase(name, criterion) {
  uploads++;
  const n = uploads;
  console.log(`UPLOAD ${n}: ${name}/statement.pdf, user ${user.email}, for ${criterion}`);
  const created = page.waitForResponse((r) => r.url() === `${BASE}/api/statements` && r.request().method() === 'POST', { timeout: 60000 });
  await tid('upload-statement-input').setInputFiles(path.join(ROOT, 'evals/cases', name, 'statement.pdf'));
  const res = await created;
  const body = await res.json();
  if (!body.id) { console.log(`UPLOAD ${n} OUTCOME: refused ${res.status()} ${JSON.stringify(body)}`); throw new Error('upload refused'); }
  let s;
  for (let i = 0; i < 90; i++) {
    s = (await api(`/api/statements/${body.id}`, { token: user.token })).data;
    if (s.status === 'ready' || s.status === 'failed') break;
    await page.waitForTimeout(2000);
  }
  console.log(`UPLOAD ${n} OUTCOME: ${s.status}${s.error ? ` (${s.error})` : ''}, summary ${s.checks && s.checks.summary.status}, lines ${s.checks && s.checks.lines.status}, row counts ${JSON.stringify(s.row_counts)}`);
  if (s.status !== 'ready') throw new Error(`${name} was not read`);
  await tid(`statement-${body.id}`).waitFor({ timeout: 30000 });
  return body.id;
}
const rowsOf = async (id) => (await api(`/api/review-rows?statement_id=${id}`, { token: user.token })).data.rows;
const find = (rows, re) => rows.find((r) => r.statement_line && re.test(r.statement_line.raw_description));
const seen = async (id) => ({
  vendor: await tid(`vendor-${id}`).inputValue(),
  category: await tid(`category-${id}`).inputValue(),
  source: (await tid(`source-${id}`).innerText()).trim(),
});
const rules = async () => (await api('/api/vendor-rules', { token: user.token })).data.rules.map((r) => ({ vendor: r.vendor, category_id: r.category_id, varies: r.varies }));
// Picks a category and clicks one of the three rule buttons, both in the browser.
async function choose(id, category, button) {
  await tid(`category-${id}`).selectOption(category);
  await tid(`${button}-${id}`).waitFor({ timeout: 20000 });
  const label = await tid(`${button}-${id}`).innerText();
  await tid(`${button}-${id}`).click();
  await tid(`${button}-${id}`).waitFor({ state: 'detached', timeout: 20000 });
  await page.waitForLoadState('networkidle');
  return label;
}

try {
  await user.signInUi(page);
  await tid('review-empty').waitFor({ timeout: 30000 });

  // ── US-14 c7, step 1: mark the vendor Varies on C01 ──
  const c01 = await uploadCase('C01', 'US-14 c7 (mark Varies) and US-16 c3');
  const rows1 = await rowsOf(c01);
  const sb1 = find(rows1, /STARBUCKS/);
  console.log(`      C01 Starbucks row on arrival: ${JSON.stringify(await seen(sb1.id))}`);
  const clicked1 = await choose(sb1.id, 'office_expense', 'rule-varies');
  const r1 = await rules();
  t.check(`US-14 c7 setup (browser): clicked "${clicked1}" on C01's Starbucks row; the vendor is Varies`, clicked1 === 'Vendor varies' && r1.length === 1 && r1[0].varies === true && r1[0].category_id === null, JSON.stringify(r1));

  // ── US-16 c3: a missed line, made by deleting a row the model read ──
  const uber = find(rows1, /UBER/);
  const key = JSON.parse(fs.readFileSync(path.join(ROOT, 'evals/cases/C01/key.json'), 'utf8')).rows.find((r) => /UBER/.test(r.raw_description));
  await tid(`delete-${uber.id}`).click();
  await tid(`delete-confirm-${uber.id}`).click();
  const missed = page.locator('[data-testid^="missed-line-"]');
  await missed.first().waitFor({ timeout: 20000 });
  const missedText = (await missed.first().innerText()).replace(/\s+/g, ' ');
  t.check('US-16 c3: deleting the read Uber row brings up one Missed line', (await missed.count()) === 1 && /Missed line/.test(missedText) && /UBER/.test(missedText), missedText);
  const added = page.waitForResponse((r) => r.url() === `${BASE}/api/review-rows` && r.request().method() === 'POST');
  await missed.first().getByRole('button', { name: 'Add row' }).click();
  const hand = await (await added).json();
  await tid(`by-hand-${hand.id}`).waitFor({ timeout: 20000 });
  await page.waitForLoadState('networkidle');
  await tid(`category-${hand.id}`).selectOption('travel');
  await tid(`purpose-${hand.id}`).fill('Ride to a client meeting');
  await tid(`purpose-${hand.id}`).press('Tab');
  await page.waitForFunction((id) => !document.querySelector(`[data-testid="post-${id}"]`).disabled, hand.id, { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  const posted = page.waitForResponse((r) => r.url().endsWith(`/api/review-rows/${hand.id}/post`));
  await tid(`post-${hand.id}`).click();
  const status = (await posted).status();
  await tid(`review-row-${hand.id}`).waitFor({ state: 'detached', timeout: 20000 });
  t.check('US-16 c3: the row added by hand posts from the browser', status === 201 && hand.id !== uber.id, `post ${status}, new row id differs from the deleted one: ${hand.id !== uber.id}`);
  await page.locator('a[href="/ledger"]').click();
  await page.waitForURL('**/ledger');
  await tid('tab-2026-01').click();
  await tid(`ledger-row-${hand.id}`).click();
  await tid('detail-source').waitFor({ timeout: 20000 });
  const source = (await tid('detail-source').innerText()).replace(/\s*\n\s*/g, ' | ');
  t.check('US-16 c3: Source shows the statement', source.includes('ending 4821') && source.includes('2026-01-01 to 2026-01-31') && source.includes('statement.pdf'), source);
  t.check(`US-16 c3: Source shows the page and line of that line in key.json (page ${key.page}, line ${key.line})`, source.includes(`Page ${key.page}, line ${key.line}:`) && source.includes(key.raw_description), source.match(/Page [^|]*/)?.[0] ?? 'none');
  t.check('US-16 c3: Source says "added by hand"', source.includes('added by hand'), source.match(/\(?added by hand\)?/)?.[0] ?? 'none');
  await page.locator('a[href="/review"]').first().click();
  await page.waitForURL('**/review');
  await tid('upload-statement-input').waitFor({ state: 'attached' });
  await page.waitForLoadState('networkidle');

  // ── US-14 c7, step 2: Update rule on a later row from the Varies vendor (C06) ──
  const c06 = await uploadCase('C06', 'US-14 c7 (Update rule on a later row)');
  const sb2 = find(await rowsOf(c06), /STARBUCKS/);
  const arrived = await seen(sb2.id);
  t.check("US-14 c7: C06's Starbucks row arrives MODEL, so the vendor is still Varies", arrived.source === 'MODEL', JSON.stringify(arrived));
  const chosen = 'office_expense';
  t.check('US-14 c7: the category picked next is not the one Claude suggested', arrived.category !== chosen, `suggested ${arrived.category}, picking ${chosen}`);
  const clicked2 = await choose(sb2.id, chosen, 'rule-update');
  const now = await seen(sb2.id);
  const r2 = (await rules()).filter((r) => /starbucks/i.test(r.vendor));
  t.check(`US-14 c7 (browser): clicked "${clicked2}"; the row shows RULE and the vendor has a rule again`, clicked2 === 'Update rule' && now.source === 'RULE' && now.category === chosen && r2.length === 1 && r2[0].varies === false && r2[0].category_id === chosen, `${JSON.stringify(now)} rules ${JSON.stringify(r2)}`);

  // ── US-14 c7, step 3: the next statement (C08) ──
  const c08 = await uploadCase('C08', 'US-14 c7 (next statement arrives RULE)');
  const sb3 = find(await rowsOf(c08), /STARBUCKS/);
  const next = await seen(sb3.id);
  t.check("US-14 c7: C08's Starbucks row arrives with that category, marked RULE", next.category === chosen && next.source === 'RULE', JSON.stringify(next));
} catch (err) {
  t.check('script stopped', false, err.message.split('\n')[0]);
} finally {
  await browser.close();
}
console.log(`UPLOADS MADE: ${uploads}`);
console.log(t.failures ? `PASS2 UPLOADS: FAIL (${t.failures})` : 'PASS2 UPLOADS: PASS');
process.exit(t.failures ? 1 : 0);
