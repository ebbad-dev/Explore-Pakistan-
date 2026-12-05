// Syncs a slice of state to localStorage under a versioned, namespaced key.
// Extracted from src/main.jsx (Phase 1) — behavior unchanged.
import { useState, useEffect } from 'react';
import { storage } from '../utils/storage.js';

export function usePersistentState(key, fallback, validate) {
  const [value, setValue] = useState(() => storage.read(key, fallback, validate));
  useEffect(() => {
    storage.write(key, value);
  }, [key, value]);
  return [value, setValue];
}
