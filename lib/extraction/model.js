// Every call to Claude made by the extraction module lives here.
// The model ID is set in one place: MODEL_ID below.
//
// Reply rules (L13, note N9): stop_reason "end_turn" is the only complete reply.
// Anything else (max_tokens, refusal, model_context_window_exceeded, ...) or a
// reply that doesn't parse throws an ExtractionError. A rate-limit reply (429)
// is retried with backoff by the SDK before anything fails.

import Anthropic from '@anthropic-ai/sdk';
import * as z from 'zod/v4';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ExtractionError } from './errors.js';

export const MODEL_ID = 'claude-sonnet-5-5';
const EFFORT = 'medium'; // the API default is high; the eval decides whether medium is enough
const MAX_TOKENS = 32000;

let client = null;
let requestCount = 0;

function getClient() {
  if (!client) client = new Anthropic({ maxRetries: 5 }); // reads ANTHROPIC_API_KEY
  return client;
}

// How many model requests this process has made (the eval prints it, T6).
export function getRequestCount() {
  return requestCount;
}

// The whole PDF goes first in every call, cached, because a long statement is
// read in pieces and each piece resends it (L11).
function pdfBlock(pdf) {
  return {
    type: 'document',
    source: { type: 'base64', media_type: 'application/pdf', data: Buffer.from(pdf).toString('base64') },
    cache_control: { type: 'ephemeral' },
  };
}

// One structured call. Returns the parsed, schema-checked object.
// `what` names the step in any error message, e.g. "page 4".
async function ask({ system, content, schema, what }) {
  const format = zodOutputFormat(schema);
  requestCount += 1;
  const stream = getClient().messages.stream({
    model: MODEL_ID,
    max_tokens: MAX_TOKENS,
    system,
    messages: [{ role: 'user', content }],
    output_config: { effort: EFFORT, format: { type: format.type, schema: format.schema } },
  });
  const message = await stream.finalMessage();

  if (message.stop_reason !== 'end_turn') {
    const why =
      message.stop_reason === 'max_tokens'
        ? 'was cut off'
        : message.stop_reason === 'refusal'
          ? 'was declined'
          : `ended early (${message.stop_reason})`;
    throw new ExtractionError(`the model's reply ${why} on ${what}. No rows were imported.`);
  }

  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ExtractionError(`the model's reply on ${what} could not be read. No rows were imported.`);
  }
  const checked = schema.safeParse(data);
  if (!checked.success) {
    throw new ExtractionError(`the model's reply on ${what} was not in the expected shape. No rows were imported.`);
  }
  return checked.data;
}

// ── Step 1: header ─────────────────────────────────────────────────────────

const HeaderSchema = z.object({
  issuer: z.string(),
  card_last4: z.string(),
  period_start: z.string(),
  period_end: z.string(),
});

export async function askHeader(pdf) {
  return ask({
    what: 'the statement header',
    schema: HeaderSchema,
    system:
      'You read credit card statements. Report only what is printed; never guess. ' +
      'Dates are YYYY-MM-DD.',
    content: [
      pdfBlock(pdf),
      {
        type: 'text',
        text:
          'From this credit card statement, read:\n' +
          '- issuer: the card issuer\'s name as printed\n' +
          '- card_last4: the last four digits of the card or account number (exactly 4 digits)\n' +
          '- period_start and period_end: the first and last day of the statement period (closing date), as YYYY-MM-DD\n' +
          'Read nothing else.',
      },
    ],
  });
}

// ── The printed summary ────────────────────────────────────────────────────

const n = () => z.number().nullable();
const SummarySchema = z.object({
  previous_balance: n(),
  payments: n(),
  other_credits: n(),
  purchases: n(),
  fees: n(),
  interest: n(),
  new_balance: n(),
  transaction_count: n(),
  total_charges: n(),
  total_credits: n(),
  payments_and_credits_subtotal: n(),
  purchases_subtotal: n(),
  fees_and_interest_subtotal: n(),
});

// Transcribes the figures the statement prints. The model does no arithmetic:
// the comparison with the rows is done in code (R29).
export async function askPrintedSummary(pdf) {
  return ask({
    what: 'the statement summary',
    schema: SummarySchema,
    system:
      'You transcribe figures printed on credit card statements. Copy numbers exactly as printed. ' +
      'Never calculate, estimate or infer a figure that is not printed: use null for anything the statement does not print.',
    content: [
      pdfBlock(pdf),
      {
        type: 'text',
        text:
          'Transcribe the statement\'s printed summary figures. Use null for any figure that is not printed anywhere.\n' +
          '- previous_balance, new_balance: as printed (a credit balance is negative)\n' +
          '- payments, other_credits: the account summary\'s payments and other credits, as negative numbers\n' +
          '- purchases: the account summary\'s purchases, as a positive number\n' +
          '- fees, interest: the account summary\'s fees charged and interest charged (negative only if printed as a net credit)\n' +
          '- transaction_count: a printed count of transactions, if the statement prints one\n' +
          '- total_charges: a printed total of all charges (positive); total_credits: a printed total of all credits (negative)\n' +
          '- payments_and_credits_subtotal, purchases_subtotal, fees_and_interest_subtotal: printed subtotals at the end of ' +
          'transaction sections with those headings (payments and credits negative, purchases positive, fees and interest as printed)\n' +
          'A figure printed with a trailing "CR" or a minus sign is negative.',
      },
    ],
  });
}

// ── Step 2: rows, one page per call ────────────────────────────────────────

const RowSchema = z.object({
  date: z.string(),
  raw_description: z.string(),
  amount: z.number(),
  direction: z.enum(['charge', 'credit']),
  statement_component: z.enum(['purchase', 'payment', 'credit', 'fee', 'interest']),
  vendor: z.string(),
  gas_or_car_repair: z.boolean(),
});
const PageSchema = z.object({
  page: z.number(),
  no_transactions: z.boolean(),
  rows: z.array(RowSchema),
});

const ROWS_SYSTEM = `You read every transaction on credit card statements, exactly and completely.
Rules:
- Read only the transactions whose first line starts on the page you are asked about. The whole statement is attached so you can see context.
- A transaction that started on the previous page and continues at the top of this page belongs to the previous page: leave it out.
- A transaction that starts at the bottom of this page and continues on the next page is yours: include it, reading its amount from the next page.
- List the transactions in the order printed, top to bottom. Never skip one, never merge two, never add one. Two identical charges on the same day are two transactions.
- Include payments, refunds, credits, fees and interest charges as transactions. Do not include summary lines, subtotals, totals or balances.
- date: the transaction date as YYYY-MM-DD. If the statement shows both a transaction date and a posting date, use the transaction date. Take the year from the statement period.
- raw_description: the description exactly as printed, joined into one line if it wraps.
- amount: a signed number. Charges (purchases, fees, interest) are positive. Payments, refunds, returns and other credits are negative. An amount printed with a minus sign or a trailing "CR", or listed in a payments and credits section, is a credit.
- direction: "charge" for a positive amount, "credit" for a negative one.
- statement_component: "payment" for a payment toward the card balance; "interest" for an interest charge (or a reversal of interest); "fee" for a fee charged by the card issuer, such as a late fee, annual fee or foreign transaction fee (or a reversal of one); "credit" for a refund, return or other credit; "purchase" for everything else.
- vendor: a short, clean merchant name a person would write, without store numbers, phone numbers, locations or payment-processor prefixes such as "SQ *", "TST*" or "PAYPAL *". If the merchant is one of the known vendors listed in the request, use that name exactly. Keep sub-brands that the statement prints differently as separate vendors: "Google Ads" and "Google Cloud" are different vendors, and so are "Amazon Marketplace" and "Amazon Web Services". Use "Card payment" for a payment toward the card, "Interest charge" for interest, and the fee's own name (for example "Late fee") for a card fee.
- gas_or_car_repair: true only for fuel or gas station purchases and car repair or car maintenance; otherwise false.
- If no transaction starts on the page, set no_transactions to true and return an empty rows list.`;

export async function askPageRows(pdf, { page, pagesTotal, header, knownVendors }) {
  const vendors = knownVendors.length ? knownVendors.join('; ') : '(none yet)';
  return ask({
    what: `page ${page}`,
    schema: PageSchema,
    system: ROWS_SYSTEM,
    content: [
      pdfBlock(pdf),
      {
        type: 'text',
        text:
          `The statement has ${pagesTotal} page(s). Its period runs from ${header.period_start} to ${header.period_end}.\n` +
          `Known vendors: ${vendors}\n\n` +
          `Read every transaction whose first line starts on page ${page}. Set "page" to ${page}.`,
      },
    ],
  });
}

// ── Categories ─────────────────────────────────────────────────────────────

const CATEGORY_GUIDE = `- advertising: ads and promotion (Google Ads, Meta ads, LinkedIn ads, sponsorships)
- parking_and_tolls: parking garages and meters, road and bridge tolls
- commissions_and_fees: payment-processor fees and sales commissions (not card issuer fees)
- contract_labor: freelancers and contractors (Upwork, Fiverr, subcontractors)
- insurance_other_than_health: business, liability and equipment insurance
- interest_other: interest on business debt
- legal_and_professional_services: lawyers, accountants, bookkeepers, legal filing services
- office_expense: postage and shipping, printing, small office items and office services
- rent_or_lease_equipment: renting equipment such as cameras, AV gear or computers
- rent_or_lease_other_business_property: coworking memberships, office or meeting-room rent, storage units
- repairs_and_maintenance: repairing business equipment and devices
- supplies: consumables and small tools and electronics used in the business
- taxes_and_licenses: business taxes, licenses, permits and state filing fees
- travel: airfare, hotels, lodging, rail, rideshare and taxis, car rental, travel booking fees
- deductible_meals: restaurants, cafes, coffee shops and food delivery for business meals
- utilities: phone, mobile, internet service
- software_and_subscriptions: software, SaaS, cloud hosting and computing, app subscriptions
- education_and_training: courses, training, conferences and certifications
- dues_and_memberships: professional association and membership dues
- bank_and_card_fees: bank and card fees
- books_and_publications: books, e-books, newspapers, magazines and research publications`;

const CategorySchema = z.object({
  items: z.array(
    z.object({
      index: z.number(),
      category_id: z.enum([
        'advertising', 'parking_and_tolls', 'commissions_and_fees', 'contract_labor',
        'insurance_other_than_health', 'interest_other', 'legal_and_professional_services',
        'office_expense', 'rent_or_lease_equipment', 'rent_or_lease_other_business_property',
        'repairs_and_maintenance', 'supplies', 'taxes_and_licenses', 'travel', 'deductible_meals',
        'utilities', 'software_and_subscriptions', 'education_and_training', 'dues_and_memberships',
        'bank_and_card_fees', 'books_and_publications', 'none',
      ]),
    })
  ),
});

// items: [{ index, vendor, raw_description, amount }]
// Returns { [index]: category_id | 'none' }.
export async function askCategories(items) {
  const lines = items.map((it) => `${it.index}. vendor "${it.vendor}"; printed "${it.raw_description}"; amount ${it.amount.toFixed(2)}`);
  const reply = await ask({
    what: 'the category suggestions',
    schema: CategorySchema,
    system:
      'You categorize business expenses for a solo consultant who files IRS Schedule C. ' +
      'Choose exactly one category id from the fixed list for each item, or "none" if no category fits.\n' +
      'Categories:\n' + CATEGORY_GUIDE + '\n' +
      'A refund or credit takes the category of the kind of purchase it reverses.',
    content: [
      {
        type: 'text',
        text: `Categorize each of these ${items.length} card transactions. Return one entry per index.\n\n${lines.join('\n')}`,
      },
    ],
  });
  const out = {};
  for (const it of reply.items) out[it.index] = it.category_id;
  return out;
}
