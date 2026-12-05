// localStorage persistence: namespacing, availability probe, validated
// read/write, and the small shape-validators used by AppProvider.
// Extracted from src/main.jsx (Phase 1) — behavior unchanged.

export const STORAGE_PREFIX = 'explorePakistan:v1:';

// Storage parser
export const storage = {
  available: (() => {
    try {
      const k = `${STORAGE_PREFIX}__probe`;
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return true;
    } catch {
      return false;
    }
  })(),
  read(key, fallback, validate = () => true) {
    if (!this.available) return fallback;
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      if (raw == null) return fallback;
      const parsed = JSON.parse(raw);
      return validate(parsed) ? parsed : fallback;
    } catch {
      return fallback; // corrupted JSON → safe default
    }
  },
  write(key, value) {
    if (!this.available) return false;
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false; // quota exceeded or blocked
    }
  },
};

export const isStringArray = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const validTrips = (v) => Array.isArray(v) && v.every((t) => isObject(t) && typeof t.id === 'string' && Array.isArray(t.days));
export const validCollections = (v) => Array.isArray(v) && v.every((c) => isObject(c) && typeof c.id === 'string' && isStringArray(c.destinationIds));
