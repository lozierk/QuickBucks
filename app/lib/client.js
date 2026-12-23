'use client';
// The browser Supabase client and the API client (note N4). Every call goes to the
// same-origin /api routes in docs/api-contract.md and sends the Supabase access token
// as a Bearer token. No page calls fetch directly.

import { createClient } from '@supabase/supabase-js';

let supabase = null;

// One browser client, created on first use (never during the server render).
// Chose the PKCE flow so the Google callback page receives a one-time code that the
// client exchanges itself (detectSessionInUrl), instead of tokens in the URL.
export function getSupabase() {
  if (!supabase) {
    supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
    );
  }
  return supabase;
}

// An API error in the contract's shape: { error, message } plus any extra fields.
export class ApiError extends Error {
  constructor(status, body) {
    super((body && body.message) || 'Something went wrong. Try again.');
    this.status = status;
    this.code = (body && body.error) || 'unknown_error';
    this.body = body || {};
  }
}

// The current access token. getSession() returns a refreshed token when the old one expired.
async function token() {
  const { data } = await getSupabase().auth.getSession();
  return data.session ? data.session.access_token : null;
}

async function send(path, { method = 'GET', json, form, raw = false } = {}) {
  const headers = {};
  const t = await token();
  if (t) headers.Authorization = `Bearer ${t}`;
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }
  let res;
  try {
    res = await fetch(path, { method, headers, body, cache: 'no-store' });
  } catch {
    throw new ApiError(0, { error: 'network_error', message: 'Could not reach QuickBucks. Check that the app is running.' });
  }
  if (!res.ok) {
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    throw new ApiError(res.status, data);
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}

const q = (params) => {
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') s.set(k, v);
  });
  const str = s.toString();
  return str ? `?${str}` : '';
};

// Reads the file name from Content-Disposition, for the two exports (R25).
function fileNameFrom(res, fallback) {
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename="?([^";]+)"?/i);
  return m ? m[1] : fallback;
}

async function download(path, fallback) {
  const res = await send(path, { raw: true });
  const blob = await res.blob();
  return { blob, fileName: fileNameFrom(res, fallback) };
}

export const api = {
  // Categories and cards
  categories: () => send('/api/categories').then((d) => d.categories),
  cards: () => send('/api/cards').then((d) => d.cards),
  answerCard: (last4, answer) =>
    send(`/api/cards/${encodeURIComponent(last4)}/finance-charge-answer`, { method: 'POST', json: { answer } }),

  // Statements
  statements: () => send('/api/statements').then((d) => d.statements),
  statement: (id) => send(`/api/statements/${id}`),
  upload: (file) => {
    const form = new FormData();
    form.append('file', file);
    return send('/api/statements', { method: 'POST', form });
  },
  extract: (id) => send(`/api/statements/${id}/extract`, { method: 'POST' }),
  statementFile: (id) => send(`/api/statements/${id}/file`),
  confirmImport: (id, reason) => send(`/api/statements/${id}/confirm-import`, { method: 'POST', json: { reason } }),
  discardStatement: (id, reason) => send(`/api/statements/${id}/discard`, { method: 'POST', json: { reason } }),

  // Review rows
  reviewRows: (params = {}) => send(`/api/review-rows${q(params)}`).then((d) => d.rows),
  addReviewRow: (body) => send('/api/review-rows', { method: 'POST', json: body }),
  patchReviewRow: (id, changes) => send(`/api/review-rows/${id}`, { method: 'PATCH', json: changes }),
  deleteReviewRow: (id) => send(`/api/review-rows/${id}`, { method: 'DELETE' }),
  postRow: (id) => send(`/api/review-rows/${id}/post`, { method: 'POST' }),
  postReady: (statementId) =>
    send('/api/review-rows/post-ready', { method: 'POST', json: statementId ? { statement_id: statementId } : {} }),

  // Ledger
  ledgerRows: (params) => send(`/api/ledger-rows${q(params)}`),
  ledgerRow: (id) => send(`/api/ledger-rows/${id}`),
  editLedgerRow: (id, changes, reason) => send(`/api/ledger-rows/${id}`, { method: 'PATCH', json: { changes, reason } }),
  voidLedgerRow: (id, reason) => send(`/api/ledger-rows/${id}/void`, { method: 'POST', json: { reason } }),
  summary: (year) => send(`/api/ledger/summary${q({ year })}`),

  // Exports (file downloads)
  exportXlsx: ({ months, year }) =>
    download(`/api/exports/xlsx${q(months ? { months: months.join(',') } : { year })}`, 'QuickBucks.xlsx'),
  exportYtdCsv: (year) => download(`/api/exports/ytd-csv${q({ year })}`, 'QuickBucks_YTD.csv'),
};

// Saves a downloaded file in the browser.
export function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
