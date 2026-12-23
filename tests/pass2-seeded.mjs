// QA pass 2, no model calls: US-06 c5, US-07 c2, US-03 c2 and US-25 c5.
// The statement and its rows are SEEDED straight into the database for a new qa-test user
// (the T2 test's pattern). The step that turns an off-list suggestion into an empty category
// (lib/extraction/index.js:117-121) is NOT exercised here; only its stored result is.
// Run against the running app:
//   node --env-file=.env tests/pass2-seeded.mjs <empty folder for the download>
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';
import ExcelJS from 'exceljs';
import { api } from './helpers.js';
import { supabaseServer } from '../lib/supabase-server.js';
import { BASE, checker, newUser, trackUrls } from './pass2-helpers.mjs';

const OUT = process.argv[2];
if (!OUT || !fs.existsSync(OUT)) throw new Error('give a folder for the download');
const t = checker();
const db = supabaseServer();
const user = await newUser('p2seed');
const ok = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };

function row(statementId, line, date, vendor, amount, category_id, category_source, business_purpose) {
  return {
    user_id: user.userId, statement_id: statementId, statement_page: 1, statement_line_no: line,
    raw_description: vendor.toUpperCase(), date, amount, direction: 'charge', statement_component: 'purchase',
    vendor, vendor_key: vendor.toLowerCase(), category_id, category_source, business_purpose,
    original: { date, amount, vendor, category_id },
  };
}
ok(await db.from('cards').insert({ user_id: user.userId, last4: '4417' }));
const st = ok(await db.from('statements').insert({
  user_id: user.userId, file_name: 'pass2_seeded_statement.pdf', file_hash: randomBytes(16).toString('hex'),
  status: 'ready', pages_total: 1, issuer: 'Chase', card_last4: '4417',
  period_start: '2026-10-15', period_end: '2026-11-14', summary_confirmed_at: new Date().toISOString(),
}).select('id').single());
const seeded = ok(await db.from('review_rows').insert([
  row(st.id, 1, '2026-10-20', 'Figma', 15, 'software_and_subscriptions', 'MODEL', 'Design tools for client work'),
  row(st.id, 2, '2026-11-04', 'Adobe', 59.99, 'software_and_subscriptions', 'MODEL', 'Design tools for client work'),
  row(st.id, 3, '2026-11-06', 'Harbor Print Shop', 84.5, null, null, ''),
]).select('id, statement_line_no, vendor, category_id, category_source, business_purpose').order('statement_line_no'));
console.log(`SEEDED statement ${st.id} (pass2_seeded_statement.pdf), 3 rows; the no-category row as stored: ${JSON.stringify(seeded[2])}`);
const [figma, adobe, empty] = seeded;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
try {
  const page = await context.newPage();
  const tid = (id) => page.getByTestId(id);
  await user.signInUi(page);
  await tid(`review-row-${empty.id}`).waitFor({ timeout: 30000 });

  // ── US-06 c5 ──
  const cell = async (id) => ({
    category: await tid(`category-${id}`).inputValue(),
    shown: await tid(`category-${id}`).evaluate((s) => s.selectedOptions[0].textContent),
    source: await tid(`source-${id}`).innerText(),
  });
  const control = await cell(figma.id);
  t.check('US-06 c5 control: a row with a category shows it, Source MODEL', control.category === 'software_and_subscriptions' && control.source === 'MODEL', JSON.stringify(control));
  const e = await cell(empty.id);
  t.check('US-06 c5: Category is empty', e.category === '' && e.shown === 'Choose a category', JSON.stringify(e));
  t.check('US-06 c5: Source is empty', e.source === '', JSON.stringify(e.source));

  // ── US-07 c2 ──
  const post = tid(`post-${empty.id}`);
  await tid(`purpose-${empty.id}`).fill('Printed proposals for a client pitch');
  const saved = page.waitForResponse((r) => r.url().endsWith(`/api/review-rows/${empty.id}`) && r.request().method() === 'PATCH');
  await tid(`purpose-${empty.id}`).press('Tab');
  await saved;
  await page.waitForLoadState('networkidle');
  const before = { purpose: await tid(`purpose-${empty.id}`).inputValue(), disabled: await post.isDisabled(), title: await post.getAttribute('title') };
  t.check('US-07 c2: with a business purpose typed, Post is disabled for the category alone', before.purpose !== '' && before.disabled && before.title === 'Choose a category to post', JSON.stringify(before));
  const refused = await api(`/api/review-rows/${empty.id}/post`, { token: user.token, method: 'POST' });
  t.check('US-07 c2: the API refuses the post', refused.status === 422 && refused.data.error === 'not_ready' && isDeepStrictEqual(refused.data.blocked_reasons, ['no_category']), `${refused.status} ${JSON.stringify(refused.data)}`);
  const none = ok(await db.from('ledger_rows').select('id').eq('user_id', user.userId));
  t.check('US-07 c2: nothing reached the ledger', none.length === 0, `${none.length} ledger rows`);
  await tid(`category-${empty.id}`).selectOption('advertising');
  await page.waitForFunction((id) => !document.querySelector(`[data-testid="post-${id}"]`).disabled, empty.id, { timeout: 20000 });
  t.check('US-07 c2: after a category is chosen, Post is enabled', await post.isEnabled(), `category ${await tid(`category-${empty.id}`).inputValue()}, enabled ${await post.isEnabled()}`);
  const posted = page.waitForResponse((r) => r.url().endsWith(`/api/review-rows/${empty.id}/post`));
  await post.click();
  const postedStatus = (await posted).status();
  await tid(`review-row-${empty.id}`).waitFor({ state: 'detached', timeout: 20000 });
  const led = await api(`/api/ledger-rows/${empty.id}`, { token: user.token });
  t.check('US-07 c2: the row posts and leaves Review', postedStatus === 201 && led.status === 200 && led.data.row.category_id === 'advertising', `post ${postedStatus}; ledger row ${led.data.row && JSON.stringify([led.data.row.vendor, led.data.row.amount, led.data.row.category_id])}`);

  // Two more ledger rows, across two months, for the ledger checks below.
  for (const r of [figma, adobe]) {
    const p = await api(`/api/review-rows/${r.id}/post`, { token: user.token, method: 'POST' });
    if (p.status !== 201) throw new Error(`setup post failed: ${p.status} ${JSON.stringify(p.data)}`);
  }

  // ── US-03 c2 ──
  const tab2 = await context.newPage();
  const urls2 = trackUrls(tab2);
  await tab2.goto(`${BASE}/ledger`);
  await tab2.getByTestId('ledger-table').waitFor({ timeout: 30000 });
  await tab2.waitForLoadState('networkidle');
  t.check('US-03 c2: /ledger in a second tab, first tab still open: ledger shows, never /login', new URL(tab2.url()).pathname === '/ledger' && !urls2.some((u) => u.includes('/login')) && (await tab2.getByTestId('logout-button').isVisible()), `urls ${JSON.stringify(urls2)}; ${await tab2.locator('[data-testid^="ledger-row-"]').count()} ledger rows on the open tab`);
  await tab2.close();
  await page.close();
  const tab3 = await context.newPage();
  const urls3 = trackUrls(tab3);
  await tab3.goto(`${BASE}/ledger`);
  await tab3.getByTestId('ledger-table').waitFor({ timeout: 30000 });
  await tab3.waitForLoadState('networkidle');
  t.check('US-03 c2: every tab closed, then /ledger in a new one: ledger shows, never /login', new URL(tab3.url()).pathname === '/ledger' && !urls3.some((u) => u.includes('/login')) && (await tab3.getByTestId('logout-button').isVisible()), `urls ${JSON.stringify(urls3)}; heading "${await tab3.locator('h1').innerText()}"`);

  // ── US-25 c5 ──
  // What the screen shows on every tab, what the API returns, and the stored rows.
  const snapshot = async (p) => {
    const screen = {};
    await p.getByTestId('tab-year').waitFor({ timeout: 30000 });
    for (const id of await p.locator('[role="tab"]').evaluateAll((els) => els.map((x) => x.dataset.testid))) {
      // Wait for this tab's own rows, not the last tab's: its response, then those rows on screen.
      const active = (await p.getByTestId(id).getAttribute('aria-selected')) === 'true';
      const query = id === 'tab-year' ? 'year=2026' : `month=${id.slice(4)}`;
      const loaded = active || id === 'tab-summary' ? null : p.waitForResponse((r) => r.url().includes(`/api/ledger-rows?${query}`) && r.ok());
      await p.getByTestId(id).click();
      if (id === 'tab-summary') await p.getByTestId('ledger-table').waitFor({ state: 'detached' });
      else {
        const ids = (loaded ? await (await loaded).json() : (await api(`/api/ledger-rows?${query}`, { token: user.token })).data).rows.map((r) => `ledger-row-${r.id}`);
        await p.waitForFunction((want) => JSON.stringify([...document.querySelectorAll('[data-testid="ledger-table"] [data-testid^="ledger-row-"]')].map((x) => x.dataset.testid)) === want, JSON.stringify(ids), { timeout: 20000 });
      }
      await p.locator('main table').first().waitFor();
      screen[id] = await p.locator('main table').first().innerText();
    }
    return {
      screen,
      rows: (await api('/api/ledger-rows?year=2026', { token: user.token })).data,
      summary: (await api('/api/ledger/summary?year=2026', { token: user.token })).data,
      stored: ok(await db.from('ledger_rows').select('*').eq('user_id', user.userId).order('id')),
    };
  };
  const recorded = await snapshot(tab3);
  const total = (s) => s.screen['tab-year'].trim().split('\n').pop().replace(/\s+/g, ' ');
  console.log(`      recorded: ${JSON.stringify(recorded.screen)}`);

  t.check('US-25 c5 setup: the recorded Year tab shows every ledger row and the API total', recorded.rows.rows.length === 3 && total(recorded) === `Total ${recorded.rows.total.toFixed(2)}`, `${recorded.rows.rows.length} rows; screen "${total(recorded)}", API ${recorded.rows.total}`);

  await tab3.getByTestId('export-button').click();
  await tab3.getByTestId('export-xlsx').check();
  const [dl] = await Promise.all([tab3.waitForEvent('download', { timeout: 30000 }), tab3.getByTestId('export-download').click()]);
  const file = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(file);
  const sha = () => createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
  const sha1 = sha();
  // Change the amount cell of the Adobe row, save, and read the file again from disk.
  const read = async () => { const w = new ExcelJS.Workbook(); await w.xlsx.readFile(file); return w; };
  const wb = await read();
  const ws = wb.getWorksheet('2026-11');
  let at = null;
  ws.eachRow((r) => r.eachCell((c) => { if (c.value === 59.99 && !at) at = c.address; }));
  if (!at) throw new Error('no 59.99 cell in the 2026-11 sheet');
  ws.getCell(at).value = 9999.99;
  await wb.xlsx.writeFile(file);
  const reread = (await read()).getWorksheet('2026-11').getCell(at).value;
  t.check('US-25 c5: the downloaded file really changed', reread === 9999.99 && sha() !== sha1, `${path.basename(file)} 2026-11!${at}: 59.99 -> ${reread}; sha256 ${sha1} -> ${sha()}`);

  await tab3.reload();
  const after = await snapshot(tab3);
  for (const part of ['screen', 'rows', 'summary', 'stored']) {
    t.check(`US-25 c5: after a reload, ${part} equal the recorded ones`, isDeepStrictEqual(after[part], recorded[part]), part === 'screen' ? `${Object.keys(after.screen).length} tabs; Year ${total(after)}; 9999.99 shown: ${JSON.stringify(after.screen).includes('9,999.99')}` : `${JSON.stringify(after[part]).length} bytes of JSON, equal: ${isDeepStrictEqual(after[part], recorded[part])}`);
  }
} catch (err) {
  t.check('script stopped', false, err.message.split('\n')[0]);
} finally {
  await browser.close();
}
console.log(t.failures ? `PASS2 SEEDED: FAIL (${t.failures})` : 'PASS2 SEEDED: PASS');
process.exit(t.failures ? 1 : 0);
