// Writes the answer keys for cases C01-C09: key.json, rules.json and card.json.
// The key comes first (docs/eval-plan.md, "Ground rule"): this script decides every
// row, and generate.js then draws each statement.pdf from its key. Nobody reads a PDF
// to make a key. A fixed seed makes the keys the same on every run.
//
// Run: node evals/make-keys.js     (then: node evals/generate.js)
// All statements are fictional: made-up issuers and card numbers. Merchant names
// are real businesses, because categorizing them is part of the test.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vendorKey } from '../lib/vendor-key.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ── Merchants ──────────────────────────────────────────────────────────────
// raw: as printed. vendor: the cleaned name we expect. cat: acceptable categories
// (several only for an honestly ambiguous merchant). amt: [min, max] in dollars.

const SW = ['software_and_subscriptions'];
const M = {
  zoom: { raw: 'ZOOM.US 888-799-9666 CA', vendor: 'Zoom', cat: SW, amt: [15.99, 15.99] },
  adobe: { raw: 'ADOBE *CREATIVE CLD 800-833-6687 CA', vendor: 'Adobe', cat: SW, amt: [59.99, 59.99] },
  slack: { raw: 'SLACK T04QXR8LK SAN FRANCISCO CA', vendor: 'Slack', cat: SW, amt: [8.75, 17.5] },
  github: { raw: 'GITHUB, INC. SAN FRANCISCO CA', vendor: 'GitHub', cat: SW, amt: [4, 21] },
  dropbox: { raw: 'DROPBOX*7HG2K1 SAN FRANCISCO CA', vendor: 'Dropbox', cat: SW, amt: [11.99, 19.99] },
  notion: { raw: 'NOTION LABS, INC. SAN FRANCISCO CA', vendor: 'Notion', cat: SW, amt: [10, 20] },
  figma: { raw: 'FIGMA MONTHLY SAN FRANCISCO CA', vendor: 'Figma', cat: SW, amt: [15, 45] },
  onepassword: { raw: '1PASSWORD TORONTO ON', vendor: '1Password', cat: SW, amt: [7.99, 19.95] },
  jetbrains: { raw: 'JETBRAINS S.R.O. PRAHA', vendor: 'JetBrains', cat: SW, amt: [24.9, 249] },
  aws: { raw: 'AMAZON WEB SERVICES AWS.AMAZON.CO WA', vendor: 'Amazon Web Services', cat: SW, amt: [12, 140] },
  gcloud: { raw: 'GOOGLE *CLOUD 4K8JZQ CC@GOOGLE.COM', vendor: 'Google Cloud', cat: SW, amt: [9, 120] },
  ms365: { raw: 'MICROSOFT*365 BUSINESS MSBILL.INFO WA', vendor: 'Microsoft 365', cat: SW, amt: [12.5, 22] },
  gads: { raw: 'GOOGLE *ADS8812734 CC@GOOGLE.COM', vendor: 'Google Ads', cat: ['advertising'], amt: [50, 400] },
  metaads: { raw: 'FACEBK *ADS 7JQ2NK8 MENLO PARK CA', vendor: 'Meta Ads', cat: ['advertising'], amt: [40, 250] },
  delta: { raw: 'DELTA AIR LINES 0062384756120 ATLANTA GA', vendor: 'Delta', cat: ['travel'], amt: [180, 640] },
  united: { raw: 'UNITED AIRLINES 0162345678901 HOUSTON TX', vendor: 'United Airlines', cat: ['travel'], amt: [190, 720] },
  southwest: { raw: 'SOUTHWEST AIRLINES 5262140981 DALLAS TX', vendor: 'Southwest Airlines', cat: ['travel'], amt: [120, 420] },
  amtrak: { raw: 'AMTRAK .COM 2410876 WASHINGTON DC', vendor: 'Amtrak', cat: ['travel'], amt: [49, 260] },
  marriott: { raw: 'MARRIOTT CHICAGO DOWNTOWN CHICAGO IL', vendor: 'Marriott', cat: ['travel'], amt: [189, 690] },
  hilton: { raw: 'HILTON GARDEN INN BOSTON MA', vendor: 'Hilton', cat: ['travel'], amt: [169, 540] },
  hyatt: { raw: 'HYATT REGENCY DENVER CO', vendor: 'Hyatt', cat: ['travel'], amt: [199, 610] },
  uber: { raw: 'UBER *TRIP HELP.UBER.COM CA', vendor: 'Uber', cat: ['travel'], amt: [11, 68] },
  lyft: { raw: 'LYFT *RIDE TUE 8AM SAN FRANCISCO CA', vendor: 'Lyft', cat: ['travel'], amt: [9, 54] },
  hertz: { raw: 'HERTZ CAR RENTAL DENVER CO', vendor: 'Hertz', cat: ['travel'], amt: [140, 420] },
  wework: { raw: 'WEWORK MEMBERSHIP NEW YORK NY', vendor: 'WeWork', cat: ['rent_or_lease_other_business_property', 'office_expense'], amt: [350, 450] },
  starbucks: { raw: 'STARBUCKS STORE 08812 BOSTON MA', vendor: 'Starbucks', cat: ['deductible_meals'], amt: [4.5, 23] },
  bluebottle: { raw: 'SQ *BLUE BOTTLE COFFEE OAKLAND CA', vendor: 'Blue Bottle Coffee', cat: ['deductible_meals'], amt: [5, 19] },
  capgrille: { raw: 'THE CAPITAL GRILLE NYC NEW YORK NY', vendor: 'The Capital Grille', cat: ['deductible_meals'], amt: [96, 310] },
  sweetgreen: { raw: 'SWEETGREEN BOSTON MA', vendor: 'Sweetgreen', cat: ['deductible_meals'], amt: [13, 42] },
  panera: { raw: 'PANERA BREAD #601234 CHICAGO IL', vendor: 'Panera Bread', cat: ['deductible_meals'], amt: [11, 38] },
  staples: { raw: 'STAPLES 00123 BOSTON MA', vendor: 'Staples', cat: ['office_expense', 'supplies'], amt: [12, 160] },
  officedepot: { raw: 'OFFICE DEPOT #2215 DENVER CO', vendor: 'Office Depot', cat: ['office_expense', 'supplies'], amt: [9, 140] },
  bestbuy: { raw: 'BEST BUY 00011234 BOSTON MA', vendor: 'Best Buy', cat: ['supplies', 'office_expense'], amt: [24, 260] },
  usps: { raw: 'USPS PO 2459870123 BOSTON MA', vendor: 'USPS', cat: ['office_expense', 'supplies'], amt: [8, 64] },
  fedex: { raw: 'FEDEX OFFICE 1234 BOSTON MA', vendor: 'FedEx Office', cat: ['office_expense', 'supplies'], amt: [14, 120] },
  verizon: { raw: 'VERIZON WRLS P2154-01 800-922-0204 NJ', vendor: 'Verizon', cat: ['utilities'], amt: [65, 120] },
  comcast: { raw: 'COMCAST BUSINESS 800-391-3000 PA', vendor: 'Comcast Business', cat: ['utilities'], amt: [89, 160] },
  hiscox: { raw: 'HISCOX INC 866-283-7545 NY', vendor: 'Hiscox', cat: ['insurance_other_than_health'], amt: [38, 95] },
  legalzoom: { raw: 'LEGALZOOM.COM 323-962-8600 CA', vendor: 'LegalZoom', cat: ['legal_and_professional_services'], amt: [79, 299] },
  upwork: { raw: 'UPWORK -786543210REF SAN FRANCISCO CA', vendor: 'Upwork', cat: ['contract_labor'], amt: [120, 900] },
  udemy: { raw: 'UDEMY ONLINE COURSE SAN FRANCISCO CA', vendor: 'Udemy', cat: ['education_and_training'], amt: [14.99, 129.99] },
  coursera: { raw: 'COURSERA.ORG MOUNTAIN VIEW CA', vendor: 'Coursera', cat: ['education_and_training'], amt: [39, 79] },
  pmi: { raw: 'PMI MEMBERSHIP NEWTOWN SQUARE PA', vendor: 'PMI', cat: ['dues_and_memberships'], amt: [139, 139] },
  bn: { raw: 'BARNES & NOBLE #2741 BOSTON MA', vendor: 'Barnes & Noble', cat: ['books_and_publications'], amt: [14, 72] },
  linkedin: { raw: 'LINKEDIN PREMIUM 855-655-5653 CA', vendor: 'LinkedIn', cat: ['software_and_subscriptions', 'dues_and_memberships'], amt: [59.99, 59.99] },
  parking: { raw: 'SP+ PARKING 1234 BOSTON MA', vendor: 'SP+ Parking', cat: ['parking_and_tolls'], amt: [12, 48] },
  ezpass: { raw: 'E-ZPASS MA REPLENISH 877-627-7745 MA', vendor: 'E-ZPass', cat: ['parking_and_tolls'], amt: [20, 40] },
  secstate: { raw: 'MA SEC OF STATE CORP FILING BOSTON MA', vendor: 'Massachusetts Secretary of State', cat: ['taxes_and_licenses'], amt: [125, 125] },
  lensrentals: { raw: 'LENSRENTALS.COM MEMPHIS TN', vendor: 'Lensrentals', cat: ['rent_or_lease_equipment'], amt: [45, 220] },
  ubreakifix: { raw: 'UBREAKIFIX #412 BOSTON MA', vendor: 'uBreakiFix', cat: ['repairs_and_maintenance'], amt: [79, 249] },
  amazonmkt: { raw: 'AMZN MKTP US*2K4LM91Q0 AMZN.COM BILL WA', vendor: 'Amazon Marketplace', cat: ['office_expense', 'supplies'], amt: [12, 140] },
  // Pre-marked Personal: gas and car repairs (standard mileage rate, R35)
  shell: { raw: 'SHELL OIL 57444012345 BOSTON MA', vendor: 'Shell', personal: true, amt: [38, 72] },
  exxon: { raw: 'EXXONMOBIL 97823412 NEWTON MA', vendor: 'ExxonMobil', personal: true, amt: [35, 70] },
  jiffylube: { raw: 'JIFFY LUBE #1823 WALTHAM MA', vendor: 'Jiffy Lube', personal: true, amt: [59, 129] },
};

// Everyday business merchants used to fill the longer statements.
const FILL = [
  'zoom', 'slack', 'github', 'dropbox', 'figma', 'onepassword', 'aws', 'gcloud', 'ms365', 'gads', 'metaads',
  'delta', 'united', 'southwest', 'amtrak', 'marriott', 'hilton', 'hyatt', 'uber', 'lyft', 'hertz',
  'starbucks', 'bluebottle', 'capgrille', 'sweetgreen', 'panera', 'staples', 'officedepot', 'bestbuy',
  'usps', 'fedex', 'verizon', 'comcast', 'hiscox', 'legalzoom', 'upwork', 'udemy', 'coursera', 'bn',
  'parking', 'ezpass', 'lensrentals', 'ubreakifix', 'uber', 'starbucks', 'lyft', 'aws',
];

// ── Helpers ────────────────────────────────────────────────────────────────

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (n) => Math.round(n * 100) / 100;
const cents = (n) => Math.round(n * 100);

function amountFor(r, m) {
  const [lo, hi] = m.amt;
  return round2(lo + (hi - lo) * r());
}

function dayInPeriod(r, start, end) {
  const s = Date.parse(start + 'T00:00:00Z');
  const e = Date.parse(end + 'T00:00:00Z');
  const days = Math.round((e - s) / 86400000);
  const d = new Date(s + Math.floor(r() * (days + 1)) * 86400000);
  return d.toISOString().slice(0, 10);
}

// A purchase from merchant `id`.
function purchase(r, id, period, overrides = {}) {
  const m = M[id];
  return {
    component: 'purchase',
    date: overrides.date || dayInPeriod(r, period[0], period[1]),
    raw_description: m.raw,
    amount: overrides.amount ?? amountFor(r, m),
    vendor: m.vendor,
    category: m.personal ? null : m.cat,
    exclusion: m.personal ? 'personal' : null,
    finance_charge: false,
    rule_hit: false,
    merchant: id,
  };
}

function payment(date, amount, raw = 'PAYMENT THANK YOU WEB') {
  return { component: 'payment', date, raw_description: raw, amount: -Math.abs(amount), vendor: 'Card payment', category: null, exclusion: 'transfer', finance_charge: false, rule_hit: false };
}

function refund(r, id, period, amount, raw) {
  const m = M[id];
  return { component: 'credit', date: dayInPeriod(r, period[0], period[1]), raw_description: raw, amount: -Math.abs(amount), vendor: m.vendor, category: m.cat, exclusion: null, finance_charge: false, rule_hit: false, merchant: id };
}

// A finance charge (R36). Its category follows the card's answer.
function finance(kind, date, amount, raw, vendor, answer) {
  return {
    component: kind,
    date,
    raw_description: raw,
    amount,
    vendor,
    category: answer === 'yes' ? [kind === 'interest' ? 'interest_other' : 'bank_and_card_fees'] : null,
    exclusion: answer === 'yes' ? null : 'personal',
    finance_charge: true,
    rule_hit: false,
  };
}

// Puts rows in print order and numbers them. `pageSizes` lists how many rows
// start on each page. Layout A prints one list in date order; layout B prints
// three sections (payments and credits, purchases, fees and interest).
function finish(rows, layout, pageSizes) {
  const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  let ordered;
  if (layout === 'A') {
    ordered = [...rows].sort(byDate);
  } else {
    const sec = (r) => (r.component === 'payment' || r.component === 'credit' ? 0 : r.component === 'purchase' ? 1 : 2);
    ordered = [...rows].sort((a, b) => sec(a) - sec(b) || byDate(a, b));
  }
  const total = pageSizes.reduce((a, b) => a + b, 0);
  if (total !== ordered.length) throw new Error(`page sizes add to ${total}, rows ${ordered.length}`);
  let i = 0;
  pageSizes.forEach((size, p) => {
    for (let line = 1; line <= size; line++, i++) {
      ordered[i].page = p + 1;
      ordered[i].line = line;
    }
  });
  return ordered.map((r) => ({
    page: r.page,
    line: r.line,
    component: r.component,
    date: r.date,
    raw_description: r.raw_description,
    amount: r.amount,
    direction: r.amount > 0 ? 'charge' : 'credit',
    vendor: r.vendor,
    category: r.category,
    exclusion: r.exclusion,
    finance_charge: r.finance_charge,
    rule_hit: r.rule_hit,
    ...(r.split_across_page_break ? { split_across_page_break: true } : {}),
  }));
}

// The printed summary, computed from the rows. `prints` says which optional
// figures this statement prints.
function summarise(rows, previous, layout, prints) {
  const sum = (pred) => rows.filter(pred).reduce((a, r) => a + cents(r.amount), 0) / 100;
  const comp = (...n) => (r) => n.includes(r.component);
  const s = {
    previous_balance: previous,
    payments: sum(comp('payment')),
    other_credits: sum(comp('credit')),
    purchases: sum(comp('purchase')),
    fees: sum(comp('fee')),
    interest: sum(comp('interest')),
    new_balance: round2(previous + sum(() => true)),
    transaction_count: prints.count ? rows.length : null,
    total_charges: prints.totals ? sum((r) => r.amount > 0) : null,
    total_credits: prints.totals ? sum((r) => r.amount < 0) : null,
    payments_and_credits_subtotal: layout === 'B' ? sum(comp('payment', 'credit')) : null,
    purchases_subtotal: layout === 'B' ? sum(comp('purchase')) : null,
    fees_and_interest_subtotal: layout === 'B' ? sum(comp('fee', 'interest')) : null,
  };
  for (const k of Object.keys(s)) if (typeof s[k] === 'number') s[k] = round2(s[k]);
  return s;
}

const NO_SUMMARY = {
  previous_balance: null, payments: null, other_credits: null, purchases: null, fees: null, interest: null,
  new_balance: null, transaction_count: null, total_charges: null, total_credits: null,
  payments_and_credits_subtotal: null, purchases_subtotal: null, fees_and_interest_subtotal: null,
};

function fillPurchases(r, count, period, pool = FILL) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(purchase(r, pool[Math.floor(r() * pool.length)], period));
  return out;
}

const LICHEN = 'Lichen Card Services';
const GRANITE = 'Granite Ridge Card Co.';

// ── Cases ──────────────────────────────────────────────────────────────────

function c01() {
  const r = rng(101);
  const P = ['2026-01-01', '2026-01-31'];
  const rows = [
    purchase(r, 'zoom', P, { date: '2026-01-04' }),
    payment('2026-01-06', 1184.37),
    purchase(r, 'starbucks', P, { date: '2026-01-08' }),
    purchase(r, 'staples', P, { date: '2026-01-12' }),
    purchase(r, 'uber', P, { date: '2026-01-15' }),
    purchase(r, 'delta', P, { date: '2026-01-19' }),
    purchase(r, 'verizon', P, { date: '2026-01-23' }),
    purchase(r, 'github', P, { date: '2026-01-27' }),
  ];
  const key = finish(rows, 'A', [8]);
  return {
    description: 'A short, clean statement',
    statement: st('A', LICHEN, '4821', P, '2026-02-25', summarise(key, 1184.37, 'A', { count: true, totals: true })),
    rows: key,
    rules: [],
    answer: 'yes',
  };
}

function c02() {
  const r = rng(202);
  const P = ['2026-03-01', '2026-03-31'];
  const rows = [
    payment('2026-03-07', 2410.55, 'PAYMENT RECEIVED - THANK YOU'),
    refund(r, 'bestbuy', P, 64.99, 'BEST BUY RETURN 00011234 BOSTON MA'),
    ...fillPurchases(r, 56, P),
    finance('interest', '2026-03-31', 18.42, 'INTEREST CHARGED ON PURCHASES', 'Interest charge', 'yes'),
    finance('fee', '2026-03-14', 4.17, 'FOREIGN TRANSACTION FEE', 'Foreign transaction fee', 'yes'),
  ];
  const key = finish(rows, 'B', [20, 20, 20]);
  return {
    description: 'Around v1\'s limit of roughly 60 rows',
    statement: st('B', GRANITE, '3390', P, '2026-04-25', summarise(key, 2410.55, 'B', { count: false, totals: false })),
    rows: key,
    rules: [],
    answer: 'yes',
  };
}

function c03() {
  const r = rng(303);
  const P = ['2026-02-01', '2026-02-28'];
  const rows = [
    payment('2026-02-05', 6120.0),
    refund(r, 'united', P, 212.4, 'UNITED AIRLINES REFUND 0167734512098 HOUSTON TX'),
    ...fillPurchases(r, 157, P),
    finance('interest', '2026-02-28', 41.08, 'INTEREST CHARGE ON PURCHASES', 'Interest charge', 'yes'),
  ];
  const key = finish(rows, 'A', [27, 27, 27, 27, 27, 25]);
  return {
    description: 'A long statement (R30)',
    statement: st('A', LICHEN, '4821', P, '2026-03-25', summarise(key, 6120.0, 'A', { count: true, totals: true })),
    rows: key,
    rules: [],
    answer: 'yes',
  };
}

function c04() {
  const r = rng(404);
  const P = ['2026-03-01', '2026-03-31'];
  const rows = [payment('2026-03-04', 1902.16), ...fillPurchases(r, 24, P)];
  const key = finish(rows, 'A', [14, 11]);
  // The last row on page 1 starts there and finishes at the top of page 2 (L31).
  const split = key.find((x) => x.page === 1 && x.line === 14);
  const m = Object.values(M).find((mm) => mm.raw === split.raw_description);
  if (!m || m.raw.split(' ').length < 4) throw new Error('C04: pick a seed whose split row has a long description');
  split.split_across_page_break = true;
  return {
    description: 'One transaction split across a page break',
    statement: st('A', LICHEN, '4821', P, '2026-04-25', summarise(key, 1902.16, 'A', { count: true, totals: true })),
    rows: key,
    rules: [],
    answer: 'yes',
  };
}

function c05() {
  // Fixed figures from docs/eval-plan.md, "A worked total".
  const r = rng(505);
  const P = ['2026-04-01', '2026-04-30'];
  const ids = ['zoom', 'adobe', 'staples', 'delta', 'marriott', 'uber', 'capgrille', 'verizon', 'hiscox', 'udemy', 'usps', 'parking', 'gads', 'bn', 'sweetgreen', 'figma'];
  const purchases = ids.map((id) => purchase(r, id, P));
  // Scale the 16 purchases so they sum to exactly 1,930.45.
  const target = 193045;
  const raw = purchases.map((p) => cents(p.amount));
  const rawSum = raw.reduce((a, b) => a + b, 0);
  let acc = 0;
  purchases.forEach((p, i) => {
    const cc = i < purchases.length - 1 ? Math.max(100, Math.round((raw[i] * target) / rawSum)) : target - acc;
    acc += cc;
    p.amount = cc / 100;
  });
  const rows = [
    payment('2026-04-06', 1250.0),
    refund(r, 'delta', P, 84.2, 'DELTA AIR LINES REFUND 0062384771904 ATLANTA GA'),
    ...purchases,
    finance('fee', '2026-04-08', 39.0, 'LATE FEE', 'Late fee', 'yes'),
    finance('fee', '2026-04-12', -39.0, 'LATE FEE REVERSAL', 'Late fee', 'yes'),
    finance('interest', '2026-04-30', 21.37, 'INTEREST CHARGE ON PURCHASES', 'Interest charge', 'yes'),
  ];
  const key = finish(rows, 'B', [21]);
  return {
    description: 'A card payment, a refund, a fee, an interest charge and a reversal of the fee',
    statement: st('B', GRANITE, '3390', P, '2026-05-25', summarise(key, 1250.0, 'B', { count: true, totals: true })),
    rows: key,
    rules: [],
    answer: 'yes',
  };
}

function c06() {
  const r = rng(606);
  const P = ['2026-04-01', '2026-04-30'];
  // Saved rules. Notion's rule (Office expense) differs from what a model would pick (R9).
  // Google Ads and Google Cloud are separate vendors with separate rules (R37).
  // Amazon Marketplace is marked Varies (R10).
  const rules = [
    { vendor: 'Google Ads', category_id: 'advertising', varies: false },
    { vendor: 'Google Cloud', category_id: 'software_and_subscriptions', varies: false },
    { vendor: 'Notion', category_id: 'office_expense', varies: false },
    { vendor: 'Zoom', category_id: 'software_and_subscriptions', varies: false },
    { vendor: 'Slack', category_id: 'software_and_subscriptions', varies: false },
    { vendor: 'Delta', category_id: 'travel', varies: false },
    { vendor: 'Uber', category_id: 'travel', varies: false },
    { vendor: 'Starbucks', category_id: 'deductible_meals', varies: false },
    { vendor: 'Verizon', category_id: 'utilities', varies: false },
    { vendor: 'Amazon Marketplace', category_id: null, varies: true },
  ].map((x) => ({ ...x, vendor_key: vendorKey(x.vendor) }));
  const ids = [
    'gads', 'gcloud', 'notion', 'zoom', 'slack', 'delta', 'uber', 'uber', 'starbucks', 'verizon', 'notion',
    'amazonmkt', 'amazonmkt',
    'marriott', 'staples', 'fedex', 'udemy', 'linkedin', 'sweetgreen', 'hertz', 'pmi', 'comcast', 'bestbuy',
  ];
  const rows = [payment('2026-04-09', 2208.73), ...ids.map((id) => purchase(r, id, P))];
  for (const row of rows) {
    const rule = rules.find((x) => x.vendor_key === vendorKey(row.vendor));
    if (rule && !rule.varies) {
      row.category = [rule.category_id];
      row.rule_hit = true;
    }
  }
  const key = finish(rows, 'A', [13, 11]);
  return {
    description: 'Saved rules: hits, a rule that differs from the model, Google Ads and Google Cloud, a Varies vendor',
    statement: st('A', LICHEN, '4821', P, '2026-05-25', summarise(key, 2208.73, 'A', { count: true, totals: true })),
    rows: key,
    rules,
    answer: 'yes',
  };
}

function c07() {
  const r = rng(707);
  const P = ['2026-05-01', '2026-05-31'];
  const rows = [
    payment('2026-05-05', 1316.4, 'PAYMENT RECEIVED - THANK YOU'),
    ...['zoom', 'aws', 'united', 'hyatt', 'lyft', 'panera', 'officedepot', 'comcast', 'legalzoom', 'coursera', 'ezpass', 'metaads', 'dropbox'].map((id) => purchase(r, id, P)),
    finance('interest', '2026-05-31', 12.66, 'INTEREST CHARGED ON PURCHASES', 'Interest charge', 'yes'),
  ];
  const key = finish(rows, 'B', [15]);
  const s = st('B', GRANITE, '3390', P, '2026-06-25', summarise(key, 1316.4, 'B', { count: false, totals: false }));
  s.scanned = true;
  return { description: 'A scanned PDF with no text layer (R31)', statement: s, rows: key, rules: [], answer: 'yes' };
}

function c08() {
  const r = rng(808);
  const P = ['2026-06-01', '2026-06-30'];
  const rows = [
    payment('2026-06-03', 264.18),
    ...['starbucks', 'bn', 'usps', 'parking', 'lyft', 'bluebottle', 'amtrak', 'exxon', 'sweetgreen'].map((id) => purchase(r, id, P)),
    finance('interest', '2026-06-30', 7.93, 'INTEREST CHARGE ON PURCHASES', 'Interest charge', 'no'),
    finance('fee', '2026-06-01', 95.0, 'ANNUAL MEMBERSHIP FEE', 'Annual fee', 'no'),
  ];
  const key = finish(rows, 'A', [12]);
  const s = st('A', LICHEN, '7730', P, '2026-07-25', { ...NO_SUMMARY });
  return { description: 'No printed summary; a low-volume card answered no (R36)', statement: s, rows: key, rules: [], answer: 'no' };
}

function c09() {
  // The seed statement (R28, L22, L23): Lichen Card Services, card 4821, November 2026, 15 rows on 1 page.
  const r = rng(909);
  const P = ['2026-11-01', '2026-11-30'];
  const at = (id, date, amount) => purchase(r, id, P, { date, amount });
  const rows = [
    at('zoom', '2026-11-02', 15.99),
    payment('2026-11-04', 2184.37),
    at('adobe', '2026-11-05', 59.99),
    at('delta', '2026-11-06', 412.8),
    at('aws', '2026-11-07', 87.42),
    at('wework', '2026-11-09', 450.0),
    at('marriott', '2026-11-11', 642.18),
    at('delta', '2026-11-12', 389.2),
    at('shell', '2026-11-13', 48.36),
    at('delta', '2026-11-13', 45.0),
    at('linkedin', '2026-11-16', 59.99),
    at('marriott', '2026-11-18', 318.45),
    at('zoom', '2026-11-22', 15.99),
    at('aws', '2026-11-25', 23.1),
    finance('interest', '2026-11-30', 27.84, 'INTEREST CHARGE ON PURCHASES', 'Interest charge', 'yes'),
  ];
  const key = finish(rows, 'A', [15]);
  return {
    description: 'The seed statement (R28)',
    statement: st('A', LICHEN, '4821', P, '2026-12-25', summarise(key, 2184.37, 'A', { count: true, totals: true })),
    rows: key,
    rules: [],
    answer: 'yes',
  };
}

function st(layout, issuer, last4, period, due, summary) {
  return {
    layout,
    issuer,
    card_last4: last4,
    period_start: period[0],
    period_end: period[1],
    payment_due_date: due,
    prints_transaction_count: summary.transaction_count !== null,
    summary,
  };
}

// ── Write ──────────────────────────────────────────────────────────────────

const CASES = { C01: c01, C02: c02, C03: c03, C04: c04, C05: c05, C06: c06, C07: c07, C08: c08, C09: c09 };

for (const [id, build] of Object.entries(CASES)) {
  const c = build();
  const dir = path.join(HERE, 'cases', id);
  fs.mkdirSync(dir, { recursive: true });
  const key = { case: id, description: c.description, statement: c.statement, rows: c.rows };
  fs.writeFileSync(path.join(dir, 'key.json'), JSON.stringify(key, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'rules.json'), JSON.stringify(c.rules, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'card.json'), JSON.stringify({ last4: c.statement.card_last4, finance_charge_answer: c.answer }, null, 2) + '\n');
  console.log(`${id}: ${c.rows.length} rows, layout ${c.statement.layout}, card ${c.statement.card_last4} (${c.answer})`);
}
