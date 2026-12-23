// Definition of done item 3: the demo walk, as the demo user, on the seed statement (C09).
// Run against the running app (npm run dev):
//   node --env-file=.env tests/demo-walk.mjs
// Needs the playwright package (npm install --no-save playwright). Reads the demo password
// from process.env.DEMO_USER_PASSWORD and types it into the real sign-in form. It never
// prints, logs or stores the password. Prints one PASS or FAIL line per step and exits
// non-zero on any FAIL. Afterwards run `npm run reset-demo` so the demo starts clean.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import ExcelJS from 'exceljs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = (process.env.TEST_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const EMAIL = 'demo@example.com';
const PASSWORD = process.env.DEMO_USER_PASSWORD;
const SEED_PDF = path.join(ROOT, 'evals/cases/C09/statement.pdf');

let failures = 0;
function step(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -- ${detail}` : ''}`);
  return ok;
}

async function main() {
  if (!PASSWORD) {
    step('sign in', false, 'DEMO_USER_PASSWORD is not set (run with node --env-file=.env)');
    process.exit(1);
  }
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  const page = await context.newPage();
  const tid = (id) => page.getByTestId(id);

  try {
    // 1. Sign in, fresh context.
    await page.goto(`${BASE}/`);
    await page.waitForURL('**/login');
    await tid('email-input').fill(EMAIL);
    await tid('password-input').fill(PASSWORD);
    await tid('login-button').click();
    await page.waitForURL('**/review', { timeout: 15000 });
    await tid('logout-button').waitFor({ timeout: 15000 });
    step('sign in (demo@example.com on /login, lands on /review with Log out)', true);

    // 2. Upload the seed statement through the real file input.
    await tid('upload-statement-input').setInputFiles(SEED_PDF);
    const outcome = await Promise.race([
      tid('summary-banner').waitFor({ timeout: 120000 }).then(() => 'read'),
      page.getByText('This statement was already imported').waitFor({ timeout: 120000 }).then(() => 'duplicate'),
    ]);
    if (outcome === 'duplicate') {
      step('upload', false, 'refused: "This statement was already imported" (run npm run reset-demo and walk again)');
      throw new Error('stop');
    }
    const bannerText = (await tid('summary-banner').innerText()).split('\n')[0];
    const rowCount = await page.locator('[data-testid^="review-row-"]').count();
    step(`upload (C09 read: banner "${bannerText}", ${rowCount} rows)`, bannerText === 'Statement totals match' && rowCount === 15);

    // Rows by their printed vendor, via the row handles.
    const rows = await page.$$eval('[data-testid^="review-row-"]', (trs) =>
      trs.map((tr) => {
        const id = tr.dataset.testid.slice('review-row-'.length);
        return {
          id,
          vendor: tr.querySelector(`[data-testid="vendor-${id}"]`).value,
          exclude: tr.querySelector(`[data-testid="exclude-${id}"]`).value,
          source: tr.children[4] ? tr.children[4].innerText.trim() : '',
        };
      })
    );
    const gas = rows.find((r) => /shell/i.test(r.vendor));
    const interest = rows.find((r) => /interest/i.test(r.vendor));
    const fitsOnScreen = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1);
    console.log(`      layout: banner, card question and 15 rows fit 1920x1080 without scrolling: ${fitsOnScreen ? 'yes' : 'no'}`);
    console.log(`      gas row "${gas && gas.vendor}" Exclude=${gas && gas.exclude}; interest row Source="${interest && interest.source}"`);

    // 3. Answer Yes to the finance-charge question.
    const question = await page.getByText('Are finance charges on card ending 4821 a business expense?').isVisible();
    await tid('card-answer-yes').click();
    await page.waitForFunction(
      (id) => {
        const tr = document.querySelector(`[data-testid="review-row-${id}"]`);
        const sel = tr && tr.querySelector(`[data-testid="category-${id}"]`);
        return sel && /Interest: other/.test(sel.selectedOptions[0].textContent) && tr.children[4].innerText.trim() === 'RULE';
      },
      interest.id,
      { timeout: 15000 }
    );
    step('answer Yes to the finance-charge question (interest row -> "Interest: other", RULE)', question && gas && gas.exclude === 'personal');

    // 4. Review: a business purpose on every row that isn't excluded.
    const toPost = rows.filter((r) => !r.exclude);
    for (const r of toPost) {
      await tid(`purpose-${r.id}`).fill(`Client work: ${r.vendor}`);
      await tid(`purpose-${r.id}`).press('Tab');
    }
    await page.waitForFunction(
      (ids) => ids.every((id) => { const b = document.querySelector(`[data-testid="post-${id}"]`); return b && !b.disabled; }),
      toPost.map((r) => r.id),
      { timeout: 20000 }
    );
    step(`review (business purpose on ${toPost.length} rows; payment and gas stay excluded; every Post enabled)`, toPost.length === 13);

    // 5. Post.
    await tid('post-all-ready-button').click();
    const posted = page.getByText(/Posted \d+ rows/);
    await posted.waitFor({ timeout: 20000 });
    const postedText = await posted.innerText();
    step(`post ("${postedText}")`, /Posted 13 rows/.test(postedText), postedText);

    // 6. Ledger.
    await page.locator('a[href="/ledger"]').click();
    await page.waitForURL('**/ledger');
    await tid('tab-2026-11').waitFor({ timeout: 15000 });
    await tid('tab-2026-11').click();
    const firstPosted = toPost[0].id;
    await tid(`ledger-row-${firstPosted}`).waitFor({ timeout: 15000 }); // rows render after the tab's fetch
    const ledgerRows = await page.locator('[data-testid^="ledger-row-"]').count();
    const sameId = await tid(`ledger-row-${firstPosted}`).count();
    const novTotal = (await page.locator('main table').first().innerText()).split('\n').pop();
    step(`ledger (Nov 2026 tab: ${ledgerRows} rows, ${novTotal.replace(/\t/g, ' ').trim()}; ledger-row id carries the Review id)`, ledgerRows === 13 && sameId === 1);

    // 7. Edit a posted row with a reason.
    await tid(`ledger-row-${firstPosted}`).click();
    await tid('detail-notes').fill('Annual plan renewal');
    const saveDisabledNoReason = await tid('detail-save').isDisabled();
    await tid('detail-reason').fill('Added the plan note for the accountant');
    await tid('detail-save').click();
    await page.getByText('Reason: Added the plan note for the accountant').waitFor({ timeout: 15000 });
    step('edit with a reason (Save disabled without one; history shows the change and reason)', saveDisabledNoReason);

    // 8. Void a different row.
    const voidId = toPost[1].id;
    await tid(`ledger-row-${voidId}`).click();
    await tid('void-button').click();
    await tid('void-reason').fill('Duplicate charge, refunded');
    await tid('void-confirm').click();
    await page.getByText('Reason: Duplicate charge, refunded').waitFor({ timeout: 15000 });
    // The tab's total refreshes after the void's own reply; wait for it, up to 10 seconds.
    await page
      .waitForFunction((before) => document.querySelector('main table').innerText.split('\n').pop() !== before, novTotal, { timeout: 10000 })
      .catch(() => {});
    const voidTag = await tid(`ledger-row-${voidId}`).innerText();
    const novTotalAfter = (await page.locator('main table').first().innerText()).split('\n').pop();
    step(`void (row stays, tagged Void; total now ${novTotalAfter.replace(/\t/g, ' ').trim()})`, /Void/.test(voidTag) && novTotalAfter !== novTotal);

    // 9. Export the .xlsx (whole year).
    await tid('export-button').click();
    await tid('export-xlsx').check();
    if (!(await tid('export-whole-year').isChecked())) await tid('export-whole-year').check();
    const [xdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), tid('export-download').click()]);
    const xName = xdl.suggestedFilename();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(await xdl.path());
    const sheets = wb.worksheets.map((w) => w.name);
    const nov = wb.getWorksheet('2026-11');
    const xTotal = nov ? Number(nov.getRow(nov.rowCount).getCell(4).value) : NaN;
    const uiTotal = Number(novTotalAfter.replace(/[^0-9.-]/g, ''));
    step(`.xlsx ("${xName}", tabs ${sheets.join(', ')}, Nov total ${xTotal})`, /^QuickBucks_2026-01_to_2026-12_exported_\d{4}-\d{2}-\d{2}\.xlsx$/.test(xName) && sheets.includes('Summary') && sheets.includes('2026-11') && Math.abs(xTotal - uiTotal) < 0.005);

    // 10. Export the year-to-date CSV.
    await tid('export-ytd-csv').check();
    const [cdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), tid('export-download').click()]);
    const cName = cdl.suggestedFilename();
    const fs = await import('node:fs');
    const csv = fs.readFileSync(await cdl.path(), 'utf8');
    const grand = csv.split(/\r?\n/).find((l) => l.startsWith('Grand total'));
    const grandAmount = grand ? Number(grand.split(',')[4]) : NaN;
    step(`CSV ("${cName}", ${grand})`, /^QuickBucks_YTD_2026-01-01_to_\d{4}-\d{2}-\d{2}_exported_\d{4}-\d{2}-\d{2}\.csv$/.test(cName) && Math.abs(grandAmount - uiTotal) < 0.005);
  } catch (err) {
    if (err.message !== 'stop') step('walk stopped', false, err.message.split('\n')[0]);
  } finally {
    await browser.close();
  }
  console.log(failures === 0 ? 'DEMO WALK: PASS' : `DEMO WALK: FAIL (${failures})`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
