import { isDemoEmail } from './demoGuard.js';

// The demo admin's password is printed on the sign-in page, so whatever it can read, anyone can read. It shows how the
// control room works without showing who the real travellers are.
export const HIDDEN = 'Hidden in the demo';
const EMAIL = /[^\s@"'<>()[\]]+@[^\s@"'<>()[\],;]+\.[a-z0-9-]+/gi;
const PRIVATE_KEYS = new Set(['phone', 'customerPhone', 'homeCity', 'additionalRequirements', 'serviceRequirements', 'note', 'refundNote', 'checkoutUrl']);
const PERSON_KEYS = new Set(['userId', 'actor', 'author']); // where a populated person sits
const PUBLIC_KEYS = new Set(['publicContactMethods']); // a business's own published contacts

const hideEmail = (email) => (isDemoEmail(email) ? email : `${email[0]}***@***`);
const hideName = (name) => name.split(/\s+/).filter(Boolean).map((part) => `${[...part][0]}***`).join(' ');

function hide(value, key = '') {
  if (typeof value === 'string') return value.replace(EMAIL, hideEmail);
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  if (Array.isArray(value)) return value.map((item) => hide(item, key));
  if (typeof value.toJSON === 'function') return hide(value.toJSON(), key); // a document, or an ObjectId (which becomes its text)

  const isPerson = typeof value.email === 'string' || PERSON_KEYS.has(key);
  const isDemo = isDemoEmail(value.email) || isDemoEmail(value.customerEmail);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => {
    if (PUBLIC_KEYS.has(k)) return [k, v];
    if (k === 'payload') return [k, {}]; // a payment provider's raw event
    if (typeof v === 'string' && v) {
      if (PRIVATE_KEYS.has(k)) return [k, HIDDEN];
      if (k === 'message' && value.actorRole === 'customer') return [k, HIDDEN];
      if (!isDemo && (k === 'customerName' || (k === 'name' && isPerson))) return [k, hideName(v)];
    }
    return [k, hide(v, k)];
  }));
}

export function hidePersonalDetails(data) {
  return hide(data);
}

// Mounted after authenticate on the admin router: rewrites every JSON reply to a demo account on its way out.
export function demoPrivacy(req, res, next) {
  if (!isDemoEmail(req.user?.email)) return next();
  req.hidePersonal = true;
  const send = res.json.bind(res);
  res.json = (body) => {
    const safe = hide(body);
    // A search must not confirm what is hidden: keep only the rows whose visible text matches.
    const q = typeof req.query?.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    if (q && Array.isArray(safe?.data?.items)) {
      safe.data.items = safe.data.items.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
      if (safe.data.pagination) Object.assign(safe.data.pagination, { total: safe.data.items.length, totalPages: 1 });
    }
    return send(safe);
  };
  return next();
}
