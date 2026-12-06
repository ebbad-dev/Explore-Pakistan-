import { fetchAllPages } from './client.js';
import { normalizePackage } from './normalize.js';

export async function fetchAllPackages({ signal } = {}) {
  const items = await fetchAllPages('/packages', { signal });
  return items.map(normalizePackage);
}
