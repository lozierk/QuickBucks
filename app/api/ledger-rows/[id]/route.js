// GET    /api/ledger-rows/{id}: a posted row with its source and full history (R12, R16, R20).
// PATCH  /api/ledger-rows/{id}: edit with a required reason, one audit entry per changed
//        field (R16-R18, R21). One database function (qb_edit_ledger_row) locks the row,
//        takes the old values from the locked copy, refuses a void row, and writes the
//        row and its entries in one transaction (L9, D8).
// DELETE /api/ledger-rows/{id}: always 405. Posted rows are only voided (R22).
import { route, json, readJson, rpcError, methodNotAllowed, ApiError, isUuid } from '../../../../lib/api/http.js';
import { isIsoDate } from '../../../../lib/api/format.js';
import { ledgerRowWithHistory, ledgerNotFound } from '../../../../lib/api/ledger.js';
import { supabaseServer } from '../../../../lib/supabase-server.js';
import { isCategoryId } from '../../../../lib/categories.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user, params }) => json(await ledgerRowWithHistory(user.id, params.id)));

const ERR = {
  reason_required: [400, 'Add a one-line reason for this change.'],
  no_changes: [400, 'Nothing changed.'],
  invalid_category: [400, "That isn't one of the 21 categories."],
  business_purpose_required: [400, 'A posted row must keep a business purpose.'],
  sign_mismatch: [400, 'A charge must have a positive amount and a credit a negative one.'],
  not_found: [404, 'No such row.'],
  row_is_void: [409, "A void row can't be edited."],
};
const fail = (code) => new ApiError(ERR[code][0], code, ERR[code][1]);
const bad = (message) => new ApiError(400, 'invalid_row', message);

export const PATCH = route(async ({ request, user, params }) => {
  const b = await readJson(request);
  const reason = typeof b.reason === 'string' ? b.reason.trim() : '';
  if (!reason) throw fail('reason_required');
  if (!isUuid(params.id)) throw ledgerNotFound();

  const input = b.changes && typeof b.changes === 'object' && !Array.isArray(b.changes) ? b.changes : {};
  const changes = {};
  if ('date' in input) {
    if (!isIsoDate(input.date)) throw bad('Date must be YYYY-MM-DD.');
    changes.date = input.date;
  }
  if ('vendor' in input) {
    const vendor = typeof input.vendor === 'string' ? input.vendor.trim() : '';
    if (!vendor) throw bad("Vendor can't be blank.");
    changes.vendor = vendor;
  }
  if ('category_id' in input) {
    if (!isCategoryId(input.category_id)) throw fail('invalid_category');
    changes.category_id = input.category_id;
  }
  if ('amount' in input) {
    if (typeof input.amount !== 'number' || !Number.isFinite(input.amount)) throw bad('Amount must be a number.');
    changes.amount = Math.round(input.amount * 100) / 100;
  }
  if ('direction' in input) {
    if (!['charge', 'credit'].includes(input.direction)) throw bad('Direction must be charge or credit.');
    changes.direction = input.direction;
  }
  if ('business_purpose' in input) {
    const purpose = typeof input.business_purpose === 'string' ? input.business_purpose.trim() : '';
    if (!purpose) throw fail('business_purpose_required');
    changes.business_purpose = purpose;
  }
  if ('notes' in input) {
    if (input.notes !== null && typeof input.notes !== 'string') throw bad('Notes must be text.');
    changes.notes = input.notes;
  }
  if (Object.keys(changes).length === 0) throw fail('no_changes');

  const { error } = await supabaseServer().rpc('qb_edit_ledger_row', {
    p_user_id: user.id,
    p_who: user.email,
    p_row_id: params.id,
    p_changes: changes,
    p_reason: reason,
  });
  if (error) {
    throw rpcError(error, { ...ERR, invalid_vendor: [400, "Vendor can't be blank."] });
  }
  return json(await ledgerRowWithHistory(user.id, params.id));
});

export const DELETE = methodNotAllowed("Posted rows can't be deleted. Void the row instead.");
