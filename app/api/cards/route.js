// GET /api/cards: the user's cards and their finance-charge answers (R36).
import { route, json, must } from '../../../lib/api/http.js';
import { ts } from '../../../lib/api/format.js';
import { supabaseServer } from '../../../lib/supabase-server.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async ({ user }) => {
  const cards = must(
    await supabaseServer()
      .from('cards')
      .select('last4, finance_charge_answer, answered_at, created_at')
      .eq('user_id', user.id)
      .order('created_at'),
    'read cards'
  );
  return json({ cards: cards.map(cardShape) });
});

function cardShape(c) {
  return {
    last4: c.last4,
    finance_charge_answer: c.finance_charge_answer,
    answered_at: ts(c.answered_at),
    created_at: ts(c.created_at),
  };
}
