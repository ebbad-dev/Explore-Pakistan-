// Formatting & small helper utilities.
import { REGIONS } from '../data/taxonomy.js';


export const pkrFormatter = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });
/** formatPkr(28500) → "PKR 28,500" */
export const formatPkr = (n) => (Number.isFinite(n) ? `PKR ${pkrFormatter.format(Math.round(n))}` : '—');
export const formatDate = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
// A calendar date some days after an ISO date. Works in UTC throughout, so no time zone can move it to the day before.
export const addDaysIso = (iso, days) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1, d + days));
  return Number.isNaN(at.getTime()) ? '' : at.toISOString().slice(0, 10);
};
export const cx = (...parts) => parts.filter(Boolean).join(' ');
export const uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const toNumber = (v, fallback = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : fallback;
};
export const labelOf = (list, id) => list.find((x) => x.id === id)?.label || id;
export const regionName = (id) => REGIONS.find((r) => r.id === id)?.name || id;
export const formatCoords = ({ lat, lng }) => `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lng).toFixed(2)}° ${lng >= 0 ? 'E' : 'W'}`;
export const durationLabel = ([a, b]) => (a === b ? `${a} day${a > 1 ? 's' : ''}` : `${a}–${b} days`);
