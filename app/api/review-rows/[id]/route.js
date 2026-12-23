// GET    /api/review-rows/{id}: one Review row.
// PATCH  /api/review-rows/{id}: edit vendor, category and its rule choice, amount, date,
//        business purpose or exclusion (R4, R5, R6, R10, R21, US-08, US-14). One database
//        function (qb_update_review_row) writes the row and any vendor rule together.
// DELETE /api/review-rows/{id}: delete a row from Review; its original values join the
//        statement's deleted_rows (US-08). One database function (qb_delete_review_row).
// Nothing here writes an audit-log entry (R7).
import { route, json, readJson, rpcError, ApiError, isUuid } from '../../../../lib/api/http.js';
import { isIsoDate } from '../../../../lib/api/format.js';
import { getReviewRow, rowNotFound } from '../../../../lib/api/review.js';
import { supabaseServer } from '../../../../lib/supabase-server.js';
import { isCategoryId } from '../../../../lib/categories.js';
import { vendorKey } from '../../../../lib/vendor-key.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user, params }) => json(await getReviewRow(user.id, params.id)));

const SIGN = [400, 'A charge must have a positive amount and a credit a negative one.'];
const bad = (message) => new ApiError(400, 'invalid_row', message);

export const PATCH = route(async ({ request, user, params }) => {
  if (!isUuid(params.id)) throw rowNotFound();
  const b = await readJson(request);
  const changes = {};

  if ('vendor' in b) {
    const vendor = typeof b.vendor === 'string' ? b.vendor.trim() : '';
    if (!vendor) throw bad("Vendor can't be blank.");
    changes.vendor = vendor;
    changes.vendor_key = vendorKey(vendor);
  }
  if ('category_id' in b) {
    if (b.category_id !== null && !isCategoryId(b.category_id)) {
      throw new ApiError(400, 'invalid_category', "That isn't one of the 21 categories.");
    }
    changes.category_id = b.category_id;
  }
  if ('rule_choice' in b && b.rule_choice !== null) {
    if (!['update_rule', 'just_this_once', 'vendor_varies'].includes(b.rule_choice)) {
      throw bad('Rule choice must be update_rule, just_this_once or vendor_varies.');
    }
    changes.rule_choice = b.rule_choice;
  }
  if ('amount' in b) {
    if (typeof b.amount !== 'number' || !Number.isFinite(b.amount)) throw bad('Amount must be a number.');
    changes.amount = Math.round(b.amount * 100) / 100;
  }
  if ('direction' in b) {
    if (!['charge', 'credit'].includes(b.direction)) throw bad('Direction must be charge or credit.');
    changes.direction = b.direction;
  }
  if (changes.amount !== undefined && changes.direction) {
    const a = changes.amount;
    if ((changes.direction === 'charge' && a < 0) || (changes.direction === 'credit' && a > 0)) {
      throw new ApiError(SIGN[0], 'sign_mismatch', SIGN[1]);
    }
  }
  if ('date' in b) {
    if (!isIsoDate(b.date)) throw bad('Date must be YYYY-MM-DD.');
    changes.date = b.date;
  }
  if ('business_purpose' in b) {
    if (b.business_purpose !== null && typeof b.business_purpose !== 'string') throw bad('Business purpose must be text.');
    changes.business_purpose = b.business_purpose || '';
  }
  if ('exclusion' in b) {
    if (![null, 'personal', 'transfer'].includes(b.exclusion)) throw bad('Exclusion must be null, personal or transfer.');
    changes.exclusion = b.exclusion;
  }

  const { error } = await supabaseServer().rpc('qb_update_review_row', {
    p_user_id: user.id,
    p_row_id: params.id,
    p_changes: changes,
  });
  if (error) {
    throw rpcError(error, {
      not_found: [404, 'No such row.'],
      sign_mismatch: SIGN,
      invalid_category: [400, "That isn't one of the 21 categories."],
      rule_choice_not_allowed: [400, "Finance-charge rows don't use vendor rules."],
      no_category_change: [400, 'Choose a different category before choosing what happens to the rule.'],
      invalid_row: [400, 'Rule choice must be update_rule, just_this_once or vendor_varies.'],
    });
  }
  return json(await getReviewRow(user.id, params.id));
});

export const DELETE = route(async ({ user, params }) => {
  if (!isUuid(params.id)) throw rowNotFound();
  // One database function: locks the statement, then the row, then sets deleted_at,
  // so a delete can't slip between a post's check and its write (D8).
  const { error } = await supabaseServer().rpc('qb_delete_review_row', { p_user_id: user.id, p_row_id: params.id });
  if (error) throw rpcError(error, { not_found: [404, 'No such row.'] });
  return new Response(null, { status: 204 });
});
