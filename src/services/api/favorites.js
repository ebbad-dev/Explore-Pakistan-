// Favorites persistence against the Phase 6 backend. The rest of the app
// only ever deals with a flat array of destination slugs (exactly the
// local-only shape it always used — see docs/PHASE_6_AUDIT.md §2), so the
// adapter here is trivial: the server returns full destination records
// (plus a favoritedAt), and this module reduces that down to the slugs
// AppProvider already knows how to work with.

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
