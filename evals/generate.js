// Builds each case's statement.pdf from its key.json (docs/eval-plan.md).
// Every key is checked first. If any key's rows don't reproduce its printed
// summary, balance equation and section subtotals to the cent, nothing is
// rendered for any case, the existing PDFs stay as they are, and the script
// exits non-zero (S7).
//
// Run: node evals/generate.js            (all cases)
//      node evals/generate.js C04 C07    (named cases)
//
// Two layouts that differ in ways that trip a parser:
//   A  one list in date order, the date first, credits with a leading minus.
//   B  three sections with subtotals, the description first, a transaction date
//      and a posting date, credits with a trailing "CR".
// C07 is "scanned": its page is rendered to an image and only the image is kept,
// so the PDF has no text layer. That needs `pdftoppm` (poppler). Without it, the
// existing C07 PDF is kept (see evals/README.md).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { checkKey } from './key-check.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CASES_DIR = path.join(HERE, 'cases');

const PAGE_BOTTOM = 726; // the last row's baseline may not go below this
const ROW = 15;
const FOOTER_Y = 752;

// ── Formatting ─────────────────────────────────────────────────────────────

function money(n) {
  return Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
const amountA = (n) => (n < 0 ? '-' : '') + money(n);
const amountB = (n) => money(n) + (n < 0 ? ' CR' : '');
const dollarsA = (n) => (n < 0 ? '-$' : '$') + money(n);
const mmdd = (iso) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}`;
const mmddyyyy = (iso) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
function nextDay(iso) {
  const d = new Date(Date.parse(iso + 'T00:00:00Z') + 86400000);
  return d.toISOString().slice(0, 10);
}

// ── Drawing helpers ────────────────────────────────────────────────────────

function txt(doc, s, x, y, opts = {}) {
  doc.font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(opts.size || 9);
  doc.text(s, x, y, { lineBreak: false, ...(opts.width ? { width: opts.width, align: opts.align || 'left' } : {}) });
}
const right = (doc, s, xRight, y, opts = {}) => txt(doc, s, xRight - 140, y, { ...opts, width: 140, align: 'right' });

function footer(doc, s, pageNo, pages) {
  txt(doc, `${s.issuer}  |  Account ending in ${s.card_last4}`, 50, FOOTER_Y, { size: 7 });
  right(doc, `Page ${pageNo} of ${pages}`, 562, FOOTER_Y, { size: 7 });
}

function pagesOf(key) {
  return Math.max(...key.rows.map((r) => r.page));
}

// Splits a description into the part printed before a page break and the rest.
function splitDescription(raw) {
  const words = raw.split(' ');
  const cut = Math.ceil(words.length / 2);
  return [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
}

// ── Layout A ───────────────────────────────────────────────────────────────

function renderA(doc, key) {
  const s = key.statement;
  const p = s.summary;
  const pages = pagesOf(key);

  for (let pageNo = 1; pageNo <= pages; pageNo++) {
    if (pageNo > 1) doc.addPage();
    let y;
    if (pageNo === 1) {
      txt(doc, s.issuer, 50, 48, { bold: true, size: 16 });
      txt(doc, `Card account ending in ${s.card_last4}`, 50, 72);
      txt(doc, `Statement period: ${mmddyyyy(s.period_start)} - ${mmddyyyy(s.period_end)}`, 50, 86);
      txt(doc, `Payment due date: ${mmddyyyy(s.payment_due_date)}`, 50, 100);
      y = 124;
      const lines = [
        ['Previous balance', p.previous_balance, dollarsA],
        ['Payments', p.payments, dollarsA],
        ['Other credits', p.other_credits, dollarsA],
        ['Purchases', p.purchases, (n) => '+' + dollarsA(n)],
        ['Fees charged', p.fees, (n) => (n < 0 ? '' : '+') + dollarsA(n)],
        ['Interest charged', p.interest, (n) => (n < 0 ? '' : '+') + dollarsA(n)],
        ['New balance', p.new_balance, dollarsA],
        ['Transactions this period', p.transaction_count, (n) => String(n)],
        ['Total charges', p.total_charges, dollarsA],
        ['Total credits', p.total_credits, dollarsA],
      ].filter(([, v]) => v !== null && v !== undefined);
      if (lines.length > 0) {
        txt(doc, 'Account summary', 50, y, { bold: true, size: 11 });
        y += 18;
        for (const [label, value, fmt] of lines) {
          txt(doc, label, 60, y);
          right(doc, fmt(value), 330, y);
          y += 13;
        }
        y += 12;
      }
    } else {
      txt(doc, s.issuer, 50, 48, { bold: true, size: 11 });
      y = 72;
    }

    const rows = key.rows.filter((r) => r.page === pageNo);
    const startsWithSplit = key.rows.some((r) => r.page === pageNo - 1 && r.split_across_page_break);
    const endsWithSplit = rows.length > 0 && rows[rows.length - 1].split_across_page_break;
    const needed = 18 + 15 + (startsWithSplit ? ROW : 0) + rows.length * ROW;
    if (endsWithSplit) {
      // Bottom-align this page's table so the split row's first line is the last line on the page.
      const top = PAGE_BOTTOM - needed + ROW;
      if (top < y) throw new Error(`${key.case}: page ${pageNo} is too full for its rows`);
      y = top;
    }
    txt(doc, pageNo === 1 ? 'Transactions' : 'Transactions (continued)', 50, y, { bold: true, size: 11 });
    y += 18;
    txt(doc, 'Date', 50, y, { bold: true });
    txt(doc, 'Description', 100, y, { bold: true });
    right(doc, 'Amount', 562, y, { bold: true });
    y += 15;

    if (startsWithSplit) {
      const prev = key.rows.find((r) => r.page === pageNo - 1 && r.split_across_page_break);
      const [, rest] = splitDescription(prev.raw_description);
      txt(doc, rest, 100, y);
      right(doc, amountA(prev.amount), 562, y);
      y += ROW;
    }
    for (const r of rows) {
      if (y > PAGE_BOTTOM) throw new Error(`${key.case}: page ${pageNo} overflows at line ${r.line}`);
      txt(doc, mmdd(r.date), 50, y);
      if (r.split_across_page_break) {
        txt(doc, splitDescription(r.raw_description)[0], 100, y);
      } else {
        txt(doc, r.raw_description, 100, y);
        right(doc, amountA(r.amount), 562, y);
      }
      y += ROW;
    }
    footer(doc, s, pageNo, pages);
  }
}

// ── Layout B ───────────────────────────────────────────────────────────────

const SECTIONS = [
  { name: 'PAYMENTS AND OTHER CREDITS', has: (r) => r.component === 'payment' || r.component === 'credit', total: 'payments_and_credits_subtotal' },
  { name: 'PURCHASES', has: (r) => r.component === 'purchase', total: 'purchases_subtotal' },
  { name: 'FEES AND INTEREST CHARGED', has: (r) => r.component === 'fee' || r.component === 'interest', total: 'fees_and_interest_subtotal' },
];

function renderB(doc, key) {
  const s = key.statement;
  const p = s.summary;
  const pages = pagesOf(key);
  const sectionOf = (r) => SECTIONS.findIndex((sec) => sec.has(r));

  for (let pageNo = 1; pageNo <= pages; pageNo++) {
    if (pageNo > 1) doc.addPage();
    let y;
    if (pageNo === 1) {
      txt(doc, s.issuer.toUpperCase(), 50, 46, { bold: true, size: 13 });
      txt(doc, `ACCOUNT NUMBER XXXX XXXX XXXX ${s.card_last4}`, 50, 66);
      txt(doc, `Opening date ${mmddyyyy(s.period_start)}`, 50, 80);
      txt(doc, `Closing date ${mmddyyyy(s.period_end)}`, 50, 94);
      txt(doc, `Payment Due Date ${mmddyyyy(s.payment_due_date)}`, 50, 108);
      txt(doc, 'Minimum Payment Due $35.00', 50, 122);
      // The summary sits in a right-hand column, on its own baselines.
      let ys = 53;
      txt(doc, 'ACCOUNT SUMMARY', 330, ys - 14, { bold: true });
      const lines = [
        ['Previous Balance', p.previous_balance],
        ['Payments', p.payments],
        ['Other Credits', p.other_credits],
        ['Purchases', p.purchases],
        ['Fees Charged', p.fees],
        ['Interest Charged', p.interest],
        ['New Balance', p.new_balance],
        ['Total Charges', p.total_charges],
        ['Total Credits', p.total_credits],
      ].filter(([, v]) => v !== null && v !== undefined);
      for (const [label, value] of lines) {
        txt(doc, label, 330, ys + 7);
        right(doc, amountB(value), 562, ys + 7);
        ys += 13;
      }
      if (p.transaction_count !== null && p.transaction_count !== undefined) {
        txt(doc, 'Number of Transactions', 330, ys + 7);
        right(doc, String(p.transaction_count), 562, ys + 7);
        ys += 13;
      }
      y = Math.max(ys + 20, 150);
      txt(doc, 'ACCOUNT ACTIVITY', 50, y, { bold: true, size: 11 });
      y += 18;
    } else {
      txt(doc, `${s.issuer.toUpperCase()}  -  ACCOUNT ACTIVITY (CONTINUED)`, 50, 46, { bold: true, size: 11 });
      y = 70;
    }
    txt(doc, 'Description', 50, y, { bold: true });
    txt(doc, 'Trans Date', 380, y, { bold: true });
    txt(doc, 'Post Date', 440, y, { bold: true });
    right(doc, 'Amount', 562, y, { bold: true });
    y += 16;

    const rows = key.rows.filter((r) => r.page === pageNo);
    let current = -1;
    for (const r of rows) {
      const sec = sectionOf(r);
      if (sec !== current) {
        const continued = key.rows.some((x) => x.page < pageNo && sectionOf(x) === sec);
        txt(doc, SECTIONS[sec].name + (continued ? ' (CONTINUED)' : ''), 50, y, { bold: true });
        y += ROW;
        current = sec;
      }
      if (y > PAGE_BOTTOM) throw new Error(`${key.case}: page ${pageNo} overflows at line ${r.line}`);
      txt(doc, r.raw_description, 50, y);
      txt(doc, mmdd(r.date), 380, y);
      txt(doc, mmdd(nextDay(r.date)), 440, y);
      right(doc, amountB(r.amount), 562, y);
      y += ROW;
      // A section's subtotal follows its last row.
      const last = key.rows.filter((x) => sectionOf(x) === sec).pop();
      if (last === r) {
        txt(doc, `TOTAL ${SECTIONS[sec].name} FOR THIS PERIOD`, 50, y, { bold: true });
        right(doc, amountB(p[SECTIONS[sec].total]), 562, y, { bold: true });
        y += ROW + 4;
      }
    }
    footer(doc, s, pageNo, pages);
  }
}

// ── Rendering ──────────────────────────────────────────────────────────────

function toBuffer(draw) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 0, info: { Title: 'Card statement', Producer: 'QuickBucks eval generator', CreationDate: new Date('2026-12-01T00:00:00Z') } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function renderCase(key) {
  const draw = key.statement.layout === 'A' ? (d) => renderA(d, key) : (d) => renderB(d, key);
  const textPdf = await toBuffer(draw);
  if (!key.statement.scanned) return textPdf;

  // "Scanned": render each page to an image with pdftoppm, then keep only the images.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-scan-'));
  try {
    const src = path.join(tmp, 'text.pdf');
    fs.writeFileSync(src, textPdf);
    execFileSync('pdftoppm', ['-r', '150', '-gray', '-png', src, path.join(tmp, 'page')]);
    const images = fs.readdirSync(tmp).filter((f) => f.endsWith('.png')).sort();
    return await toBuffer((doc) => {
      images.forEach((img, i) => {
        if (i > 0) doc.addPage();
        doc.image(path.join(tmp, img), 0, 0, { width: 612, height: 792 });
      });
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function hasPdftoppm() {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const wanted = process.argv.slice(2);
  const ids = fs.readdirSync(CASES_DIR).filter((d) => /^C\d+$/.test(d)).sort();
  const keys = [];
  for (const id of ids) {
    const file = path.join(CASES_DIR, id, 'key.json');
    if (!fs.existsSync(file)) {
      console.error(`REFUSED: ${id} has no key.json. No PDF was written.`);
      process.exit(1);
    }
    keys.push(JSON.parse(fs.readFileSync(file, 'utf8')));
  }

  // Check every key before rendering anything (S7).
  let bad = false;
  for (const key of keys) {
    for (const problem of checkKey(key)) {
      console.error(`REFUSED: ${key.case} key: ${problem}`);
      bad = true;
    }
  }
  if (bad) {
    console.error('No PDF was written. Fix the key(s) above and run again.');
    process.exit(1);
  }

  // Render everything in memory first, so a drawing error writes nothing.
  const out = [];
  for (const key of keys) {
    if (wanted.length && !wanted.includes(key.case)) continue;
    if (key.statement.scanned && !hasPdftoppm()) {
      const existing = path.join(CASES_DIR, key.case, 'statement.pdf');
      if (fs.existsSync(existing)) {
        console.log(`${key.case}: pdftoppm not found; keeping the existing scanned statement.pdf`);
        continue;
      }
      console.error(`${key.case}: needs pdftoppm (poppler) to make its scanned PDF. No PDF was written.`);
      process.exit(1);
    }
    out.push([key, await renderCase(key)]);
  }
  for (const [key, pdf] of out) {
    fs.writeFileSync(path.join(CASES_DIR, key.case, 'statement.pdf'), pdf);
    console.log(`${key.case}: statement.pdf written (${key.rows.length} rows, layout ${key.statement.layout}${key.statement.scanned ? ', scanned' : ''})`);
  }
}

main().catch((err) => {
  console.error(`generate.js failed: ${err.message}`);
  process.exit(1);
});
