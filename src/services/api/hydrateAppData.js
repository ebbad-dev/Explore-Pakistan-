// Makes the backend API the live production data source for DESTINATIONS and
// TOUR_PACKAGES without touching every one of their ~15 call sites across
// main.jsx and domain.js. Both are plain exported arrays (not reassignable
// consts' bindings, but mutable objects) — every module that imported them
// already holds a reference to the same array, so replacing their *contents*
// in place is visible everywhere immediately, with zero other code changes.
//
// This keeps exactly one source of truth at runtime (the API; the static
// data files only seed the arrays' shape/identity and remain the module-load
// fallback if a page renders before hydration ever runs, e.g. in tests that
// import main.jsx without awaiting this).
import { DESTINATIONS } from '../../data/destinations.js';
import { TOUR_PACKAGES } from '../../data/packages.js';
import { STORIES } from '../../data/stories.js';
import { fetchAllStories } from './stories.js';
import { fetchAllDestinations } from './destinations.js';
import { fetchAllPackages } from './packages.js';

function replaceContents(targetArray, nextItems) {
  targetArray.length = 0;
  targetArray.push(...nextItems);
}

export async function hydrateAppData({ signal } = {}) {
  const [destinations, packages, stories] = await Promise.all([
    fetchAllDestinations({ signal }),
    fetchAllPackages({ signal }),
    fetchAllStories({ signal }),
  ]);

  if (!destinations.length || !packages.length) {
    // Never swap in an empty/partial dataset — that would silently blank out
    // the whole app instead of surfacing a real error to retry from.
    throw new Error('The server returned no destinations or packages.');
  }

  // A superseded route/retry must never publish a stale catalogue.
  if (signal?.aborted) throw new DOMException('Catalogue request aborted', 'AbortError');

  replaceContents(DESTINATIONS, destinations);
  replaceContents(TOUR_PACKAGES, packages);
  // Empty published stories are valid; never resurrect unpublished content from fixtures.
  replaceContents(STORIES, stories);
  return { destinationCount: destinations.length, packageCount: packages.length, storyCount: stories.length };
}
