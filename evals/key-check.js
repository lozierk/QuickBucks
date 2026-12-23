// Checks an answer key before any PDF is made from it (S7).
// The rows must reproduce the printed summary, the balance equation and any
// section subtotals to the cent, by the table in docs/eval-plan.md
// ("What each printed figure includes"). Returns a list of problems; empty means good.

import { CATEGORY_IDS } from '../lib/categories.js';

const c = (n) => Math.round(Number(n) * 100);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function checkKey(key) {
  const problems = [];
  const s = key.statement || {};
  const p = s.summary || {};
  const rows = key.rows || [];

  // Each row on its own.
  rows.forEach((r, i) => {
    const where = `row ${i + 1} (page ${r.page}, line ${r.line})`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) problems.push(`${where}: bad date`);
    if (r.date < s.period_start || r.date > s.period_end) problems.push(`${where}: date outside the period`);
    if ((r.amount > 0 && r.direction !== 'charge') || (r.amount < 0 && r.direction !== 'credit') || r.amount === 0) {
      problems.push(`${where}: amount sign and direction disagree`);
    }
    if (!['purchase', 'payment', 'credit', 'fee', 'interest'].includes(r.component)) problems.push(`${where}: bad component`);
    if (r.component === 'payment' && r.exclusion !== 'transfer') problems.push(`${where}: a payment must be a transfer`);
    if (r.finance_charge !== (r.component === 'fee' || r.component === 'interest')) problems.push(`${where}: finance_charge disagrees with component`);
    if (r.category !== null && !(Array.isArray(r.category) && r.category.length > 0 && r.category.every((id) => CATEGORY_IDS.includes(id)))) {
      problems.push(`${where}: category must be null or a list of category ids`);
    }
    if (r.exclusion && r.category !== null) problems.push(`${where}: an excluded row has no category`);
    if (!r.exclusion && r.category === null) problems.push(`${where}: a row that isn't excluded needs a category`);
  });

  // Page and line: line is the nth transaction on its page, starting at 1, in print order.
  const seen = {};
  rows.forEach((r, i) => {
    seen[r.page] = (seen[r.page] || 0) + 1;
    if (r.line !== seen[r.page]) problems.push(`row ${i + 1}: expected line ${seen[r.page]} on page ${r.page}, found ${r.line}`);
    if (i > 0 && r.page < rows[i - 1].page) problems.push(`row ${i + 1}: pages out of order`);
  });

  // The printed figures.
  const sum = (pred) => rows.filter(pred).reduce((a, r) => a + c(r.amount), 0);
  const comp = (...names) => (r) => names.includes(r.component);
  const expect = (name, printed, computed) => {
    if (printed === null || printed === undefined) return;
    if (!isNum(printed)) problems.push(`${name}: not a number`);
    else if (c(printed) !== computed) {
      problems.push(`${name}: printed ${printed.toFixed(2)}, rows give ${(computed / 100).toFixed(2)}`);
    }
  };
  if (isNum(p.transaction_count) && p.transaction_count !== rows.length) {
    problems.push(`transaction_count: printed ${p.transaction_count}, key has ${rows.length} rows`);
  }
  expect('total_charges', p.total_charges, sum((r) => c(r.amount) > 0));
  expect('total_credits', p.total_credits, sum((r) => c(r.amount) < 0));
  expect('payments', p.payments, sum(comp('payment')));
  expect('other_credits', p.other_credits, sum(comp('credit')));
  expect('purchases', p.purchases, sum(comp('purchase')));
  expect('fees', p.fees, sum(comp('fee')));
  expect('interest', p.interest, sum(comp('interest')));
  if (isNum(p.previous_balance) && p.new_balance !== null && p.new_balance !== undefined) {
    expect('new_balance (balance equation)', p.new_balance, c(p.previous_balance) + sum(() => true));
  }
  expect('payments_and_credits_subtotal', p.payments_and_credits_subtotal, sum(comp('payment', 'credit')));
  expect('purchases_subtotal', p.purchases_subtotal, sum(comp('purchase')));
  expect('fees_and_interest_subtotal', p.fees_and_interest_subtotal, sum(comp('fee', 'interest')));

  // The printed balance equation must also hold on its own figures.
  if ([p.previous_balance, p.payments, p.other_credits, p.purchases, p.fees, p.interest, p.new_balance].every(isNum)) {
    const total = c(p.previous_balance) + c(p.payments) + c(p.other_credits) + c(p.purchases) + c(p.fees) + c(p.interest);
    if (total !== c(p.new_balance)) problems.push('balance equation: printed figures do not add up to the printed new balance');
  }

  // Layout B prints its section subtotals; layout A prints none.
  if (s.layout === 'B') {
    for (const f of ['payments_and_credits_subtotal', 'purchases_subtotal', 'fees_and_interest_subtotal']) {
      if (!isNum(p[f])) problems.push(`${f}: layout B prints every section subtotal`);
    }
  }
  if (s.layout === 'A') {
    for (const f of ['payments_and_credits_subtotal', 'purchases_subtotal', 'fees_and_interest_subtotal']) {
      if (p[f] !== null && p[f] !== undefined) problems.push(`${f}: layout A prints no section subtotals`);
    }
  }
  return problems;
}
