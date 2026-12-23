// Display helpers shared by the Review and Ledger screens.

// 1234.5 -> "1,234.50"; -1000 -> "-1,000.00" (credits show as negative numbers, US-05).
export function money(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '';
  return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const cents = (n) => Math.round(Number(n) * 100);

// "2026-11" -> "Nov 2026"
export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// "2026-11-03T14:12:09Z" -> local date and time
export function when(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

// Builds { id: label } from the categories list.
export function categoryLabels(categories) {
  const out = {};
  (categories || []).forEach((c) => {
    out[c.id] = c.label;
  });
  return out;
}

// Why a Review row can't post, in words (blocked_reasons, docs/api-contract.md).
export const BLOCKED_TEXT = {
  no_business_purpose: 'Add a business purpose to post',
  no_category: 'Choose a category to post',
  excluded: "Excluded rows don't post",
  waiting_on_card_question: 'Answer the card question to post',
  statement_totals_mismatch: "Statement totals don't match",
  import_unverified: "This import couldn't be verified",
};

// Short forms for the Post all ready message (US-32).
export const SKIPPED_TEXT = {
  no_business_purpose: 'no business purpose',
  no_category: 'no category',
  excluded: 'excluded',
  waiting_on_card_question: 'waiting on the card question',
  statement_totals_mismatch: "statement totals don't match",
  import_unverified: 'import not verified',
};
