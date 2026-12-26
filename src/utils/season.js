// The months a place is at its best, read from what its own page says ("Mid-May to September; …").
import { addDaysIso } from './format.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SEASON_MONTHS = { spring: [2, 3, 4], summer: [5, 6, 7], autumn: [8, 9, 10], winter: [11, 0, 1] };
const NAME = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const RANGE = new RegExp(`${NAME}\\s*(?:to|until|–|-)\\s*(?:(?:early|mid|late)[- ])?${NAME}`, 'i');
const monthNo = (s) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(s.toLowerCase()));

/** Month numbers (0 to 11), in order. Empty when a place is good all year, or says nothing about it. */
export function bestMonthsOf(place) {
  const text = String(place?.bestMonths || '').split(';')[0];
  if (/all year/i.test(text)) return [];
  const m = text.match(RANGE);
  let months;
  if (m) {
    const from = monthNo(m[1]); const to = monthNo(m[2]);
    months = Array.from({ length: ((to - from + 12) % 12) + 1 }, (_, i) => (from + i) % 12);
  } else months = (place?.seasons || []).flatMap((s) => SEASON_MONTHS[s] || []);
  const set = [...new Set(months)].sort((a, b) => a - b);
  return set.length >= 12 ? [] : set;
}

/** The months good for every place on a trip. Places that are good all year never narrow it. */
export function sharedBestMonths(places) {
  const lists = places.map(bestMonthsOf).filter((l) => l.length);
  return lists.length ? lists[0].filter((m) => lists.every((l) => l.includes(m))) : [];
}

const two = (n) => String(n).padStart(2, '0');
export const isoOf = (y, m, d) => `${y}-${two(m + 1)}-${two(d)}`;
export const todayIso = (now = new Date()) => isoOf(now.getFullYear(), now.getMonth(), now.getDate());
export const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && addDaysIso(s, 0) === s;
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** The weeks of a month, Monday first; null where a cell belongs to another month. */
export function monthWeeks(y, m) {
  const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => isoOf(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
