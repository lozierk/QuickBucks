// POST /api/cards/{last4}/finance-charge-answer: answer once whether finance charges
// on this card are a business expense (R36, US-30). One database function
// (qb_answer_card) saves the answer and updates the waiting Review rows together,
// taking the same card lock as the read's final save (D8).
import { route, json, must, readJson, rpcError, ApiError } from '../../../../../lib/api/http.js';
import { ts } from '../../../../../lib/api/format.js';
import { supabaseServer } from '../../../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async ({ request, user, params }) => {
  const last4 = String(params.last4 || '');
  const notFound = [404, `No card ending ${last4}.`];
  const body = await readJson(request);
  if (body.answer !== 'yes' && body.answer !== 'no') {
    throw new ApiError(400, 'invalid_answer', 'Answer must be yes or no.');
  }
  if (!/^\d{4}$/.test(last4)) throw new ApiError(404, 'not_found', notFound[1]);

  const db = supabaseServer();
  const { data, error } = await db.rpc('qb_answer_card', { p_user_id: user.id, p_last4: last4, p_answer: body.answer });
  if (error) {
    throw rpcError(error, {
      invalid_answer: [400, 'Answer must be yes or no.'],
      not_found: notFound,
      already_answered: [409, `Card ending ${last4} already has an answer, and it can't be changed in this build.`],
    });
  }
  const card = must(
    await db.from('cards').select('last4, finance_charge_answer, answered_at, created_at').eq('user_id', user.id).eq('last4', last4).single(),
    'read card'
  );
  return json(
    {
      card: {
        last4: card.last4,
        finance_charge_answer: card.finance_charge_answer,
        answered_at: ts(card.answered_at),
        created_at: ts(card.created_at),
      },
      rows_updated: data.rows_updated,
    },
    201
  );
});
