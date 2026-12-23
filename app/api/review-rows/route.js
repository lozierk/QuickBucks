// GET  /api/review-rows: the Review queue (R2, R3, US-06), optionally one statement or
//      only flagged rows (US-34).
// POST /api/review-rows: add a row by hand, for example from a missed line (US-08, US-12).
// Nothing here writes an audit-log entry (R7).
import { route, json, must, readJson, ApiError, isUuid } from '../../../lib/api/http.js';
import { isIsoDate } from '../../../lib/api/format.js';
import { listReviewRows, getReviewRow } from '../../../lib/api/review.js';
import { getStatement, loadStatementContext, statementChecks } from '../../../lib/api/statements.js';
import { supabaseServer } from '../../../lib/supabase-server.js';
import { vendorKey } from '../../../lib/vendor-key.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user, url }) => {
  const statementId = url.searchParams.get('statement_id');
  if (statementId && !isUuid(statementId)) return json({ rows: [] });
  const rows = await listReviewRows(user.id, {
    statementId: statementId || null,
    flagged: url.searchParams.get('flagged') === 'true',
  });
  return json({ rows });
});

const invalidRow = () => new ApiError(400, 'invalid_row', 'Date, amount, direction and vendor are required.');

export const POST = route(async ({ request, user }) => {
  const b = await readJson(request);
  const amount = typeof b.amount === 'number' ? b.amount : Number.NaN;
  const vendor = typeof b.vendor === 'string' ? b.vendor.trim() : '';
  if (!isIsoDate(b.date) || !Number.isFinite(amount) || !['charge', 'credit'].includes(b.direction) || !vendor) {
    throw invalidRow();
  }
  if (!b.statement_id) throw invalidRow();
  if ((b.direction === 'charge' && amount < 0) || (b.direction === 'credit' && amount > 0)) {
    throw new ApiError(400, 'sign_mismatch', 'A charge must have a positive amount and a credit a negative one.');
  }

  const st = await getStatement(user.id, b.statement_id);
  if (st.status !== 'ready') {
    throw new ApiError(409, 'statement_not_ready', 'Rows can be added only after the statement has been read.');
  }

  // A row from a missed line keeps that line's page, line and text (D5). The id must be
  // in the statement's current missed lines, so a line is repaired once, and only while
  // it is missed. A unique index (migration 003) backs this when two requests race.
  let line = null;
  if (b.from_missed_line_id != null) {
    const { byStatement } = await loadStatementContext(user.id, [st.id]);
    const checks = statementChecks(st, byStatement[st.id]);
    const missed = checks ? checks.lines.missed_lines : [];
    line = missed.find((l) => l.id === b.from_missed_line_id);
    if (!line) throw invalidRow();
  }

  const db = supabaseServer();
  const key = vendorKey(vendor);
  const rule = must(
    await db.from('vendor_rules').select('category_id, varies').eq('user_id', user.id).eq('vendor_key', key).maybeSingle(),
    'read vendor rule'
  );
  const categoryId = rule && !rule.varies ? rule.category_id : null;
  const rounded = Math.round(amount * 100) / 100;

  const insert = await db
      .from('review_rows')
      .insert({
        user_id: user.id,
        statement_id: st.id,
        statement_page: line ? line.page : null,
        statement_line_no: line ? line.line : null,
        raw_description: line ? line.text : null,
        added_by_hand: true,
        from_missed_line_id: line ? line.id : null,
        date: b.date,
        amount: rounded,
        direction: b.direction,
        statement_component: b.direction === 'charge' ? 'purchase' : 'credit',
        vendor,
        vendor_key: key,
        category_id: categoryId,
        category_source: categoryId ? 'RULE' : null,
        original: { date: b.date, amount: rounded, direction: b.direction, vendor, category_id: categoryId },
      })
      .select('id')
      .single();
  if (insert.error && insert.error.code === '23505') throw invalidRow(); // this missed line was just repaired
  const inserted = must(insert, 'add review row');
  return json(await getReviewRow(user.id, inserted.id), 201);
});
