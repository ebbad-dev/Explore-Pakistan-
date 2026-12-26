// Makes the backend API the live production data source for DESTINATIONS and TOUR_PACKAGES without touching every one of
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
    // Never swap in an empty/partial dataset — that would silently blank out the whole app instead of surfacing a real error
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
