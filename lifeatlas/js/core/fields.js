// The custom field engine. A record carries its own field definitions, so the app
// never depends on a fixed list of categories or fields.
import { isDate, shortDate, longDate } from './dates.js';
import { money, parseMoney, cadence, UNITS } from './money.js';

export const FIELD_TYPES = {
  text: 'Short text', long: 'Long text', number: 'Number', currency: 'Money', payment: 'Regular payment',
  percent: 'Percentage', date: 'Date', select: 'Choice', bool: 'Yes or no', tel: 'Phone number',
  email: 'Email address', url: 'Website', ref: 'Reference number',
};
export const isMoney = f => f.type === 'currency' || f.type === 'payment';
export const isEmpty = v => v === null || v === undefined || v === '';

const ok = value => ({ value });
const bad = error => ({ error });

export function parse(field, raw) {
  if (field.type === 'payment') {
    if (!raw || !String(raw.amount ?? '').trim()) return ok(null);
    const amount = parseMoney(raw.amount), every = Number(raw.every);
    if (amount === null) return bad('Enter an amount like 145 or 145.50.');
    if (!Number.isInteger(every) || every < 1 || every > 60) return bad('Enter how often as a whole number from 1 to 60.');
    if (!Object.hasOwn(UNITS, raw.unit)) return bad('Choose weeks, months or years.');
    return ok({ amount, every, unit: raw.unit, ...(raw.skip ? { skip: true } : {}) });
  }
  const t = String(raw ?? '').trim();
  if (!t) return ok(null);
  switch (field.type) {
    case 'currency': { const v = parseMoney(t); return v === null ? bad('Enter an amount like 1,425 or 1425.50.') : ok(v); }
    case 'number': case 'percent': {
      const s = t.replace(/[,%]/g, '');
      return /^-?\d{1,12}(\.\d{1,6})?$/.test(s) ? ok(Number(s)) : bad('Enter a number.');
    }
    case 'date': return isDate(t) ? ok(t) : bad('Enter a real date.');
    case 'bool': return ok(t === 'yes');
    case 'select': return field.options.includes(t) ? ok(t) : bad('Choose one of the options.');
    case 'email': return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(t) ? ok(t) : bad('Enter an email address like name@example.com.');
    case 'url': return safeUrl(t) ? ok(safeUrl(t)) : bad('Enter a web address that starts with https://');
    case 'tel': return /^[+()\d\s-]{3,30}$/.test(t) ? ok(t) : bad('Enter a phone number.');
    default: return ok(t.slice(0, field.type === 'long' ? 20_000 : 500));
  }
}

// Only web links ever become links: javascript:, data: and the rest are refused.
export function safeUrl(t) {
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : 'https://' + t);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null;
  } catch { return null; }
}

export function toRaw(f) {
  const v = f.value;
  if (f.type === 'payment') return v ? { amount: (v.amount / 100).toFixed(2), every: String(v.every), unit: v.unit, skip: !!v.skip } : { amount: '', every: String(f.every || 1), unit: f.unit || 'month', skip: false };
  if (isEmpty(v)) return '';
  if (f.type === 'currency') return (v / 100).toFixed(2);
  if (f.type === 'bool') return v ? 'yes' : 'no';
  if (f.dp) return v.toFixed(f.dp);
  return String(v);
}

export function show(f, v = f.value, long = false) {
  if (isEmpty(v)) return '';
  switch (f.type) {
    case 'currency': return money(v);
    case 'payment': return `${money(v.amount)} ${cadence(v)}`;
    case 'percent': return `${v}%`;
    case 'number': return (f.dp ? v.toFixed(f.dp) : v.toLocaleString('en-GB', { maximumFractionDigits: 6 })) + (f.unit ? (/^[a-z]\//.test(f.unit) ? '' : ' ') + f.unit : '');
    case 'date': return (long ? longDate : shortDate)(v);
    case 'bool': return v ? 'Yes' : 'No';
    default: return String(v);
  }
}
