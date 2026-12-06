import { fetchAllPages } from './client.js';
import { normalizeDestination } from './normalize.js';

export async function fetchAllDestinations({ signal } = {}) {
  const items = await fetchAllPages('/destinations', { signal });
  return items.map(normalizeDestination);
}
