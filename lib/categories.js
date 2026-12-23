// The fixed list of 21 Schedule C categories (R35), in R35 order.
// The app reads this list, and evals/categories.json holds the same list
// (evals/run.js --checks-only confirms the two are identical).
// Personal and Transfer are exclusions (R6), never categories.

const LIST = [
  ['advertising', 'Advertising', '8'],
  ['parking_and_tolls', 'Parking and tolls', '9'],
  ['commissions_and_fees', 'Commissions and fees', '10'],
  ['contract_labor', 'Contract labor', '11'],
  ['insurance_other_than_health', 'Insurance, other than health', '15'],
  ['interest_other', 'Interest: other', '16b'],
  ['legal_and_professional_services', 'Legal and professional services', '17'],
  ['office_expense', 'Office expense', '18'],
  ['rent_or_lease_equipment', 'Rent or lease: equipment', '20a'],
  ['rent_or_lease_other_business_property', 'Rent or lease: other business property', '20b'],
  ['repairs_and_maintenance', 'Repairs and maintenance', '21'],
  ['supplies', 'Supplies', '22'],
  ['taxes_and_licenses', 'Taxes and licenses', '23'],
  ['travel', 'Travel', '24a'],
  ['deductible_meals', 'Deductible meals', '24b'],
  ['utilities', 'Utilities', '25'],
  ['software_and_subscriptions', 'Software and subscriptions', '27b'],
  ['education_and_training', 'Education and training', '27b'],
  ['dues_and_memberships', 'Dues and memberships', '27b'],
  ['bank_and_card_fees', 'Bank and card fees', '27b'],
  ['books_and_publications', 'Books and publications', '27b'],
];

function label(name, line) {
  return line === '27b' ? `${name} (line 27b, other expenses)` : `${name} (line ${line})`;
}

export const CATEGORIES = LIST.map(([id, name, line]) => ({
  id,
  name,
  schedule_c_line: line,
  label: label(name, line),
}));

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export function isCategoryId(value) {
  return typeof value === 'string' && CATEGORY_IDS.includes(value);
}

export function categoryById(id) {
  return CATEGORIES.find((c) => c.id === id) || null;
}
