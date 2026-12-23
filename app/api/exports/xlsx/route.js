// GET /api/exports/xlsx: one tab per chosen month plus a Summary tab (R23, R25, R26, US-25).
// Built from the database at request time and streamed straight to the response;
// nothing is written to disk. Plain values and simple formatting, so it opens in
// Google Sheets. Chose exceljs because it writes .xlsx to a stream with no native parts.
import { PassThrough, Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { route, ApiError } from '../../../../lib/api/http.js';
import { isMonth, isYear, cents, todayInZone } from '../../../../lib/api/format.js';
import { ledgerRowsForMonths, ledgerRowsBetween } from '../../../../lib/api/ledger.js';
import { CATEGORIES, categoryById } from '../../../../lib/categories.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MONEY = '#,##0.00;-#,##0.00';
const COLUMNS = ['Date', 'Vendor', 'Category', 'Amount', 'Notes'];

export const GET = route(async ({ user, url }) => {
  const monthsParam = url.searchParams.get('months');
  const yearParam = url.searchParams.get('year');
  const invalid = () => new ApiError(400, 'invalid_period', 'Choose one or more months, or a year.');
  if ((monthsParam === null) === (yearParam === null)) throw invalid();

  let months;
  let rows;
  let first;
  let last;
  if (monthsParam !== null) {
    months = [...new Set(monthsParam.split(',').map((m) => m.trim()).filter(Boolean))].sort();
    if (months.length === 0 || !months.every(isMonth)) throw invalid();
    rows = await ledgerRowsForMonths(user.id, months); // only the chosen months are queried
    first = months[0];
    last = months[months.length - 1];
  } else {
    if (!isYear(yearParam)) throw invalid();
    rows = await ledgerRowsBetween(user.id, `${yearParam}-01-01`, `${yearParam}-12-31`);
    months = [...new Set(rows.map((r) => String(r.date).slice(0, 7)))].sort();
    first = `${yearParam}-01`;
    last = `${yearParam}-12`;
  }
  if (rows.length === 0) throw new ApiError(422, 'nothing_to_export', 'No posted rows in the months you chose.');

  const workbook = buildWorkbook(months, rows);
  const fileName = `QuickBucks_${first}_to_${last}_exported_${todayInZone()}.xlsx`;

  const stream = new PassThrough();
  workbook.xlsx.write(stream).then(
    () => stream.end(),
    (err) => stream.destroy(err)
  );
  return new Response(Readable.toWeb(stream), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
});

function buildWorkbook(months, rows) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'QuickBucks';

  // Summary first: the category-by-month grid for the chosen months, void rows left out.
  const summary = wb.addWorksheet('Summary');
  const perCat = {};
  const perMonth = Object.fromEntries(months.map((m) => [m, 0]));
  for (const r of rows) {
    if (r.void) continue;
    const m = String(r.date).slice(0, 7);
    perCat[r.category_id] = perCat[r.category_id] || {};
    perCat[r.category_id][m] = (perCat[r.category_id][m] || 0) + cents(r.amount);
    perMonth[m] += cents(r.amount);
  }
  const head = summary.addRow(['Category', ...months, 'Total']);
  head.font = { bold: true };
  for (const cat of CATEGORIES) {
    if (!perCat[cat.id]) continue;
    const values = months.map((m) => (perCat[cat.id][m] || 0) / 100);
    const total = months.reduce((acc, m) => acc + (perCat[cat.id][m] || 0), 0) / 100;
    summary.addRow([cat.label, ...values, total]);
  }
  const grand = months.reduce((acc, m) => acc + perMonth[m], 0);
  const totalRow = summary.addRow(['Total', ...months.map((m) => perMonth[m] / 100), grand / 100]);
  totalRow.font = { bold: true };
  summary.getColumn(1).width = 52;
  for (let i = 2; i <= months.length + 2; i++) {
    summary.getColumn(i).width = 14;
    summary.getColumn(i).numFmt = MONEY;
  }

  // One tab per month: the ledger's columns and a Total row. Void rows are marked and
  // left out of the total.
  for (const m of months) {
    const ws = wb.addWorksheet(m);
    ws.columns = [
      { header: COLUMNS[0], width: 12 },
      { header: COLUMNS[1], width: 30 },
      { header: COLUMNS[2], width: 50 },
      { header: COLUMNS[3], width: 14, style: { numFmt: MONEY } },
      { header: COLUMNS[4], width: 70 },
    ];
    ws.getRow(1).font = { bold: true };
    let total = 0;
    for (const r of rows) {
      if (String(r.date).slice(0, 7) !== m) continue;
      const cat = categoryById(r.category_id);
      const notes = [r.business_purpose, r.notes].filter((v) => v && String(v).trim()).join(' | ');
      const row = ws.addRow([r.date, r.vendor, cat ? cat.label : r.category_id, Number(r.amount), r.void ? `VOID. ${notes}` : notes]);
      if (r.void) row.font = { color: { argb: 'FF888888' }, strike: true };
      else total += cents(r.amount);
    }
    const t = ws.addRow(['Total', '', '', total / 100, '']);
    t.font = { bold: true };
  }
  return wb;
}
