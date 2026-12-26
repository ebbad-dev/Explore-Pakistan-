// Favorites persistence against the Phase 6 backend.

import { apiFetch } from './client.js';
import { mutateWithCsrf } from './csrf.js';

export async function listFavoriteSlugs({ signal } = {}) {
  const { items } = await apiFetch('/favorites', { signal });
  return items.map((d) => d.slug);
}

export async function addFavorite(destinationSlug, { signal } = {}) {
  await mutateWithCsrf(`/favorites/${encodeURIComponent(destinationSlug)}`, { signal });
}

export async function removeFavorite(destinationSlug, { signal } = {}) {
  await mutateWithCsrf(`/favorites/${encodeURIComponent(destinationSlug)}`, { method: 'DELETE', signal });
}
