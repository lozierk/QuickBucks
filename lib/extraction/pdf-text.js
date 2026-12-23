// Reads a PDF's own text layer in code, with no model involved.
// Two jobs:
//   1. Count the physical pages (L12, S3).
//   2. Pull the statement's transaction lines out of the text, for the
//      line-by-line check (R31).

import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// Returns { pages_total, has_text_layer, pages: [[lineText, ...], ...] }.
// pages[i] holds the text lines of page i + 1, top to bottom.
export async function readPdfText(pdf) {
  const data = new Uint8Array(pdf); // pdf.js takes ownership of the bytes, so hand it a copy
  const task = getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const doc = await task.promise;

  try {
    const pages = [];
    let hasText = false;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const lines = groupIntoLines(content.items);
      if (lines.some((l) => l.trim() !== '')) hasText = true;
      pages.push(lines);
    }
    return { pages_total: doc.numPages, has_text_layer: hasText, pages };
  } finally {
    await task.destroy();
  }
}

// Counts pages only. Used at upload to refuse files over 100 pages.
export async function countPdfPages(pdf) {
  const task = getDocument({ data: new Uint8Array(pdf), isEvalSupported: false, verbosity: 0 });
  try {
    const doc = await task.promise;
    return doc.numPages;
  } finally {
    await task.destroy();
  }
}

// Text items that share a baseline (within 2 points) form one line.
function groupIntoLines(items) {
  const rows = [];
  for (const item of items) {
    if (!item.str || item.str.trim() === '') continue;
    const x = item.transform[4];
    const y = item.transform[5];
    let row = rows.find((r) => Math.abs(r.y - y) <= 2);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, str: item.str });
  }
  rows.sort((a, b) => b.y - a.y); // PDF y grows upward, so the top line has the largest y
  return rows.map((r) =>
    r.parts
      .sort((a, b) => a.x - b.x)
      .map((p) => p.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

// ── Statement lines ────────────────────────────────────────────────────────
//
// A transaction line holds a short date (MM/DD, no year) and ends in an amount.
// Full dates (MM/DD/YYYY) in the header are ignored, so "Statement period
// 11/01/2026 - 11/30/2026" is never mistaken for a transaction.
// A line with a short date but no amount starts a transaction that continues on
// a later line (a wrapped description, or a page break, C04). The transaction
// belongs to the page where it starts (L31).
// A credit is printed with a leading minus or a trailing "CR".

const SHORT_DATE = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/;
const AMOUNT_AT_END = /(-)?\s*\$?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(\s*CR)?\s*$/;

// Returns [{ id, page, line, text, date, amount }], or null when the PDF has no text layer.
// `line` is the nth transaction that starts on its page, counting from 1.
export function statementLinesFromText(pdfText, { period_start, period_end }) {
  if (!pdfText || !pdfText.has_text_layer) return null;

  const out = [];
  const perPage = {};
  let pending = null; // a dated line still waiting for its amount

  const finish = (page, text, md, amountMatch) => {
    perPage[page] = (perPage[page] || 0) + 1;
    const line = perPage[page];
    const cents = toCents(amountMatch[2]) * (amountMatch[1] || amountMatch[3] ? -1 : 1);
    out.push({
      id: missedLineId(page, line),
      page,
      line,
      text: text.replace(/\s+/g, ' ').trim(),
      date: fullDate(md.month, md.day, period_start, period_end),
      amount: cents / 100,
    });
  };

  pdfText.pages.forEach((lines, index) => {
    const page = index + 1;
    for (const text of lines) {
      const dateMatch = text.match(SHORT_DATE);
      const amountMatch = text.match(AMOUNT_AT_END);
      if (dateMatch && amountMatch) {
        pending = null;
        finish(page, text, { month: +dateMatch[1], day: +dateMatch[2] }, amountMatch);
      } else if (dateMatch) {
        pending = { page, text, md: { month: +dateMatch[1], day: +dateMatch[2] } };
      } else if (amountMatch && pending) {
        finish(pending.page, `${pending.text} ${text}`, pending.md, amountMatch);
        pending = null;
      }
    }
  });
  return out;
}

export function missedLineId(page, line) {
  return `ml_p${page}_l${line}`;
}

function toCents(text) {
  const [whole, frac] = text.replace(/,/g, '').split('.');
  return Number(whole) * 100 + Number(frac);
}

// A short date takes its year from the statement period. A period that runs
// from December into January puts December dates in the earlier year.
function fullDate(month, day, periodStart, periodEnd) {
  const startYear = Number(String(periodStart || '').slice(0, 4));
  const endYear = Number(String(periodEnd || '').slice(0, 4)) || startYear;
  const startMonth = Number(String(periodStart || '').slice(5, 7));
  let year = endYear;
  if (startYear && startYear !== endYear && month >= startMonth) year = startYear;
  if (!year) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
