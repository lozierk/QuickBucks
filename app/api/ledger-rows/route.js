// GET /api/ledger-rows: posted rows for a month tab, the Year tab, or a summary total's
// drill-down (R13, R15, US-17, US-18). Void rows are listed and left out of `total` (R22).
// There is no POST (rows enter the ledger only by posting) and no DELETE (R22).
import { route, json, methodNotAllowed, ApiError } from '../../../lib/api/http.js';
import { isMonth, isYear, money } from '../../../lib/api/format.js';
import { ledgerRowsForMonths, ledgerRowsBetween, ledgerRowShape, totalCents } from '../../../lib/api/ledger.js';
import { isCategoryId } from '../../../lib/categories.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user, url }) => {
  const month = url.searchParams.get('month');
  const year = url.searchParams.get('year');
  const categoryId = url.searchParams.get('category_id') || null;
  const valid = (month && !year && isMonth(month)) || (year && !month && isYear(year));
  if (!valid) throw new ApiError(400, 'invalid_period', 'Send month=YYYY-MM or year=YYYY.');
  if (categoryId && !isCategoryId(categoryId)) {
    throw new ApiError(400, 'invalid_category', "That isn't one of the 21 categories.");
  }

  const rows = month
    ? await ledgerRowsForMonths(user.id, [month], { categoryId })
    : await ledgerRowsBetween(user.id, `${year}-01-01`, `${year}-12-31`, { categoryId });
  return json({
    period: month || year,
    category_id: categoryId,
    rows: rows.map(ledgerRowShape),
    total: money(totalCents(rows)),
  });
});

const NO_DELETE = "Posted rows can't be deleted. Void the row instead.";
export const DELETE = methodNotAllowed(NO_DELETE);
export const POST = methodNotAllowed('Rows enter the ledger only by posting from Review.');
