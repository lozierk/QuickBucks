// GET /api/ledger/summary: the category-by-month grid with row, column and grand totals
// (R14, US-18). With no year, the newest year that has posted rows (L18, S6). Void rows
// count for `years` and `months` (they stay visible) but are left out of every figure.
import { route, json, ApiError } from '../../../../lib/api/http.js';
import { isYear, cents, money } from '../../../../lib/api/format.js';
import { ledgerYears, ledgerRowsBetween } from '../../../../lib/api/ledger.js';
import { CATEGORIES } from '../../../../lib/categories.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user, url }) => {
  const asked = url.searchParams.get('year');
  if (asked !== null && !isYear(asked)) throw new ApiError(400, 'invalid_period', 'Send year=YYYY.');

  const years = await ledgerYears(user.id);
  if (years.length === 0 && asked === null) {
    return json({ year: null, years: [], months: [], categories: [], month_totals: {}, grand_total: 0 });
  }
  const year = asked !== null ? Number(asked) : years[0];
  const rows = await ledgerRowsBetween(user.id, `${year}-01-01`, `${year}-12-31`, { columns: 'date, amount, category_id, void' });

  const months = [...new Set(rows.map((r) => String(r.date).slice(0, 7)))].sort();
  const live = rows.filter((r) => !r.void);

  const monthTotals = {};
  for (const m of months) monthTotals[m] = 0;
  const byCategory = {};
  for (const r of live) {
    const m = String(r.date).slice(0, 7);
    const c = cents(r.amount);
    monthTotals[m] += c;
    byCategory[r.category_id] = byCategory[r.category_id] || {};
    byCategory[r.category_id][m] = (byCategory[r.category_id][m] || 0) + c;
  }

  const categories = CATEGORIES.filter((cat) => byCategory[cat.id]).map((cat) => {
    const by_month = {};
    let total = 0;
    for (const m of months) {
      const v = byCategory[cat.id][m] || 0;
      by_month[m] = money(v);
      total += v;
    }
    return { category_id: cat.id, label: cat.label, by_month, total: money(total) };
  });

  const month_totals = {};
  let grand = 0;
  for (const m of months) {
    month_totals[m] = money(monthTotals[m]);
    grand += monthTotals[m];
  }
  return json({ year, years, months, categories, month_totals, grand_total: money(grand) });
});
