// Small value helpers shared by the routes: money in cents, timestamps, dates,
// "today" in APP_TIME_ZONE (L19), and paging past PostgREST's 1000-row limit.

export const cents = (n) => Math.round(Number(n) * 100);
export const money = (c) => Math.round(c) / 100;

// Database numerics arrive as numbers or strings; the contract sends numbers.
export function num(v) {
  return v === null || v === undefined ? null : Number(v);
}

// "2026-02-03T14:11:40.123456+00:00" -> "2026-02-03T14:11:40Z" (UTC, ISO 8601).
export function ts(v) {
  if (!v) return null;
  return new Date(v).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export function isIsoDate(v) {
  if (typeof v !== 'string' || !ISO_DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function isMonth(v) {
  return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

export function isYear(v) {
  return typeof v === 'string' && /^\d{4}$/.test(v);
}

// The first day of the month after `month` ("2026-12" -> "2027-01-01").
export function nextMonthStart(month) {
  let [y, m] = month.split('-').map(Number);
  m += 1;
  if (m === 13) {
    m = 1;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, '0')}-01`;
}

export function timeZone() {
  return process.env.APP_TIME_ZONE || 'America/New_York';
}

// Today as YYYY-MM-DD in APP_TIME_ZONE.
export function todayInZone(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

// Runs a Supabase select in pages of 1000 until every row is read.
// `build` returns a fresh query builder each time (a builder can't be reused).
export async function selectAll(build, what = 'query') {
  const out = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await build().range(from, from + size - 1);
    if (error) throw new Error(`${what} failed: ${error.message}`);
    out.push(...data);
    if (data.length < size) return out;
  }
}
