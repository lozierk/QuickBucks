// T2 (migration 004): a posted row's ledger id equals its Review row's id, whether it
// posts on its own (POST /api/review-rows/{id}/post) or with Post all ready
// (POST /api/review-rows/post-ready). The statement and its rows are written straight
// into the database for a qa-test-* user, so no model call is made.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { qaUser, api } from './helpers.js';
import { supabaseServer } from '../lib/supabase-server.js';

function userIdFrom(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
}

function reviewRow(userId, statementId, line, vendor, amount) {
  const values = { date: '2026-11-04', amount, vendor, category_id: 'software_and_subscriptions' };
  return {
    user_id: userId, statement_id: statementId, statement_page: 1, statement_line_no: line,
    raw_description: vendor.toUpperCase(), date: values.date, amount, direction: 'charge',
    statement_component: 'purchase', vendor, vendor_key: vendor.toLowerCase(),
    category_id: values.category_id, category_source: 'MODEL',
    business_purpose: 'Design tools for client work', original: values,
  };
}

test('T2: a ledger row reuses its Review row id', async () => {
  const { token } = await qaUser('t2');
  const userId = userIdFrom(token);
  const db = supabaseServer();

  const card = await db.from('cards').insert({ user_id: userId, last4: '4417' });
  assert.equal(card.error, null, card.error?.message);
  const st = await db.from('statements').insert({
    user_id: userId, file_name: 't2_statement.pdf', file_hash: randomBytes(16).toString('hex'),
    status: 'ready', pages_total: 1, issuer: 'Chase', card_last4: '4417',
    period_start: '2026-10-15', period_end: '2026-11-14', summary_confirmed_at: new Date().toISOString(),
  }).select('id').single();
  assert.equal(st.error, null, st.error?.message);
  const rows = await db.from('review_rows').insert([
    reviewRow(userId, st.data.id, 1, 'Figma', 15),
    reviewRow(userId, st.data.id, 2, 'Adobe', 59.99),
  ]).select('id, statement_line_no').order('statement_line_no');
  assert.equal(rows.error, null, rows.error?.message);
  const [first, second] = rows.data;

  // One row on its own.
  const one = await api(`/api/review-rows/${first.id}/post`, { token, method: 'POST' });
  assert.equal(one.status, 201, JSON.stringify(one.data));
  assert.equal(one.data.id, first.id);

  // The rest with Post all ready.
  const all = await api('/api/review-rows/post-ready', { token, method: 'POST', body: { statement_id: st.data.id } });
  assert.equal(all.status, 200, JSON.stringify(all.data));
  assert.deepEqual(all.data.posted_row_ids, [second.id]);

  const ledger = await db.from('ledger_rows').select('id, review_row_id').eq('user_id', userId);
  assert.equal(ledger.error, null, ledger.error?.message);
  assert.equal(ledger.data.length, 2);
  for (const row of ledger.data) assert.equal(row.id, row.review_row_id);
});
