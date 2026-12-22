import { fetchAllPages } from './client.js';

export function safeStoryCoverUrl(value) {
  if (typeof value !== 'string' || !value || /[\\\u0000-\u0020]/.test(value)) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? value : null; }
  catch { return null; }
}

export function normalizeStory(doc) {
  if (!doc || typeof doc.slug !== 'string' || !/^[a-z0-9-]+$/.test(doc.slug) || typeof doc.title !== 'string' || doc.isPublished !== true || !Array.isArray(doc.sections)) throw new Error('Invalid story returned by the server.');
  const cover = safeStoryCoverUrl(doc.coverImage?.url);
  return { id: doc.slug, title: doc.title, category: doc.category,
    destinationIds: Array.isArray(doc.destinationSlugs) ? doc.destinationSlugs : [],
    dek: doc.dek || '', sections: doc.sections.map(({ heading, body }) => ({ heading, body })),
    pullQuote: doc.pullQuote || '', coverImage: cover ? { path: cover, alt: doc.coverImage.alt || '' } : null,
    authorName: doc.authorName || '', featured: doc.featured === true };
}

export async function fetchAllStories({ signal } = {}) {
  const stories = (await fetchAllPages('/stories', { signal })).map(normalizeStory);
  if (new Set(stories.map(s => s.id)).size !== stories.length) throw new Error('Duplicate story slug returned by the server.');
  return stories;
}

export function selectHomeStories(stories) {
  const preferred = ['lahore-walled-city-after-dark', 'karakoram-highway-slowly', 'guest-not-spectator-kalash'];
  return [...new Map([...stories.filter(s => s.featured), ...preferred.map(id => stories.find(s => s.id === id)).filter(Boolean), ...stories].map(s => [s.id, s])).values()].slice(0, 3);
}
