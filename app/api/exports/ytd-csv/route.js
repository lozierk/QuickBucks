// GET /api/exports/ytd-csv: a year-to-date CSV grouped by Schedule C category, with a
// total per category and a grand total (R24, R25, R26, US-26). Void rows are left out.
// For the current year the range ends today in APP_TIME_ZONE (L19); for a past year,
// December 31. Streamed straight to the response; nothing is written to disk.
import { route, ApiError } from '../../../../lib/api/http.js';
import { isYear, cents, todayInZone } from '../../../../lib/api/format.js';
import { ledgerYears, ledgerRowsBetween } from '../../../../lib/api/ledger.js';
import { CATEGORIES } from '../../../../lib/categories.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const nothing = () => new ApiError(422, 'nothing_to_export', 'No posted rows in the months you chose.');

export const GET = route(async ({ user, url }) => {
  const asked = url.searchParams.get('year');
  if (asked !== null && !isYear(asked)) throw new ApiError(400, 'invalid_period', 'Choose one or more months, or a year.');

  let year = asked;
  if (year === null) {
    const years = await ledgerYears(user.id); // newest year with posted rows (L18)
    if (years.length === 0) throw nothing();
    year = String(years[0]);
  }
  const today = todayInZone();
  const end = year === today.slice(0, 4) ? today : `${year}-12-31`;
  const rows = await ledgerRowsBetween(user.id, `${year}-01-01`, end, {
    includeVoid: false,
    columns: 'date, vendor, category_id, amount, business_purpose, notes, void, posted_at, id',
  });
  if (rows.length === 0) throw nothing();

  const lines = buildCsv(rows);
  const fileName = `QuickBucks_YTD_${year}-01-01_to_${end}_exported_${today}.csv`;
  const encoder = new TextEncoder();
  let i = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (i < lines.length) controller.enqueue(encoder.encode(lines[i++] + '\r\n'));
      else controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
});

// Categories in R35 order; rows by date within each. Amounts summed in cents.
function buildCsv(rows) {
  const out = [row(['Category', 'Schedule C line', 'Date', 'Vendor', 'Amount', 'Business purpose', 'Notes'])];
  let grand = 0;
  for (const cat of CATEGORIES) {
    const mine = rows.filter((r) => r.category_id === cat.id);
    if (mine.length === 0) continue;
    let total = 0;
    for (const r of mine) {
      const c = cents(r.amount);
      total += c;
      out.push(row([cat.name, cat.schedule_c_line, r.date, r.vendor, amount(c), r.business_purpose, r.notes ?? '']));
    }
    out.push(row([`${cat.name} total`, '', '', '', amount(total), '', '']));
    grand += total;
  }
  out.push(row(['Grand total', '', '', '', amount(grand), '', '']));
  return out;
}

const amount = (c) => (c / 100).toFixed(2);

// A field holding a comma, a double quote or a line break is quoted, and a double
// quote inside it is doubled, so it stays one field on one record.
function field(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function row(values) {
  return values.map(field).join(',');
}
