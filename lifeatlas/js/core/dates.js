// Calendar dates are 'YYYY-MM-DD' strings with no time zone. Arithmetic runs on
// UTC day numbers, so clock changes can't add or lose a day.
const DAY = 86_400_000;
const pad = n => String(n).padStart(2, '0');
const make = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
export const parts = s => s.split('-').map(Number);
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function isDate(s) {
  if (!/^\d{4}-\d\d-\d\d$/.test(s || '')) return false;
  const [y, m, d] = parts(s);
  return y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);
}
export const today = (now = new Date()) => make(now.getFullYear(), now.getMonth() + 1, now.getDate());
const num = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / DAY; };
export const daysBetween = (a, b) => num(b) - num(a);
export function addDays(s, n) { const t = new Date((num(s) + n) * DAY); return make(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
// 31 Jan + 1 month = 28 or 29 Feb.
export function addMonths(s, n) {
  const [y, m, d] = parts(s), i = y * 12 + m - 1 + n, Y = Math.floor(i / 12), M = i - Y * 12 + 1;
  return make(Y, M, Math.min(d, lastDay(Y, M)));
}
export const shift = (s, n, unit) => unit === 'month' ? addMonths(s, n) : unit === 'week' ? addDays(s, 7 * n) : unit === 'year' ? addMonths(s, 12 * n) : addDays(s, n);
// 29 Feb is shown on 28 Feb in other years.
export function nextAnnual(s, from) {
  const [y] = parts(s), [fy] = parts(from);
  const k = Math.max(0, fy - y), a = addMonths(s, 12 * k);
  return a >= from ? a : addMonths(s, 12 * (k + 1));
}
export function monthsBetween(a, b) { const [y, m, d] = parts(a), [Y, M, D] = parts(b); return (Y - y) * 12 + M - m - (D < d && D !== lastDay(Y, M) ? 1 : 0); }

const fmt = opts => { const f = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }); return s => f.format(num(s) * DAY); };
export const longDate = fmt({ day: 'numeric', month: 'long', year: 'numeric' });
export const shortDate = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
export const fullToday = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
export const monthYear = fmt({ month: 'long', year: 'numeric' });
export const monthLetter = fmt({ month: 'narrow' });
export const weekday = fmt({ weekday: 'short' });

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function until(from, to) {
  const d = daysBetween(from, to);
  if (d === 0) return 'Today';
  if (d < 0) return `${plural(-d, 'day')} ago`;
  if (d <= 120) return plural(d, 'day');
  const m = monthsBetween(from, to);
  return m < 36 ? plural(m, 'month') : plural(Math.floor(m / 12), 'year');
}
