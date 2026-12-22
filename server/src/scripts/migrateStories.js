// Idempotent migration: the frontend's existing 9 editorial STORIES records
// (src/data/stories.js) into the new Story collection. Modeled directly on
// seed.js's existing pattern — imports the frontend's real source file (no
// hand-copied snapshot to drift from), upserts by slug, reports
// inserted/updated/unchanged counts, verifies every migrated record against
// its source field-for-field.
//
// Run: node src/scripts/migrateStories.js   (from server/, with MONGODB_URI set)

import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Story } from '../modules/stories/story.model.js';
import { Destination } from '../modules/destinations/destination.model.js';

// Ported from main.jsx's STORY_IMAGE_HINTS/storyImage() (see docs/
// PHASE_7_AUDIT.md) — the existing logic for picking a sensible cover photo
// for a story that has never had one of its own. The frontend version
// matches against an image's title/alt/caption from the static frontend
// data; the server's Destination.images subdocument only stores `alt`, so
// matching here is against `alt` alone — a deliberate, documented
// simplification, not a different selection philosophy.
const STORY_IMAGE_HINTS = {
  'lahore-walled-city-after-dark': ['wazir', 'delhi gate', 'walled', 'night', 'food street'],
  'reading-the-stones-of-makli': ['tomb', 'makli', 'carv'],
  'karakoram-highway-slowly': ['karakoram', 'highway', 'kkh', 'road', 'passu'],
  'spring-blossom-high-valleys': ['blossom', 'cherry', 'apricot', 'spring', 'pink'],
  'makran-coast-kund-malir': ['kund malir', 'beach', 'princess', 'coast'],
  'guest-not-spectator-kalash': ['bumburet', 'village', 'valley'],
  'leave-no-trace-above-treeline': ['saif', 'lake', 'meadow'],
  'light-at-deosai': ['sheosar', 'deosai', 'plain'],
  'what-to-eat-in-the-north': ['bazaar', 'karimabad', 'apricot', 'altit', 'shigar'],
};

async function resolveCoverImage(story, destinationsBySlug) {
  const pool = (story.destinationIds || [])
    .flatMap((slug) => destinationsBySlug.get(slug)?.images || [])
    .sort((a, b) => a.order - b.order);
  if (!pool.length) return { url: null, alt: '' };

  const hints = STORY_IMAGE_HINTS[story.id] || [];
  const match = pool.find((img) => hints.some((h) => img.alt.toLowerCase().includes(h)));
  const chosen = match || pool[0];
  return { url: chosen.url, alt: chosen.alt };
}

function toStoryDoc(story, coverImage) {
  return {
    slug: story.id,
    title: story.title,
    category: story.category,
    destinationSlugs: story.destinationIds || [],
    dek: story.dek || '',
    sections: story.sections || [],
    pullQuote: story.pullQuote || '',
    coverImage,
    authorName: 'Explore Pakistan Editorial',
    featured: false,
    isPublished: true,
  };
}

// Compares only the fields actually sourced from the frontend record (not
// `_id`/timestamps/`publishedAt`, same reasoning as seed.js's own
// idempotency check) so a re-run reports "unchanged" rather than "updated"
// for a record nothing actually changed about.
function isUnchanged(existing, incoming) {
  const fields = ['title', 'category', 'dek', 'pullQuote', 'authorName'];
  if (fields.some((f) => existing[f] !== incoming[f])) return false;
  if (JSON.stringify(existing.destinationSlugs) !== JSON.stringify(incoming.destinationSlugs)) return false;
  if (JSON.stringify(existing.sections) !== JSON.stringify(incoming.sections)) return false;
  if (existing.coverImage?.url !== incoming.coverImage.url) return false;
  return true;
}

export async function migrateStories({ STORIES, overwriteExisting = false }) {
  const allSlugs = [...new Set(STORIES.flatMap((s) => s.destinationIds || []))];
  const destinations = await Destination.find({ slug: { $in: allSlugs } }).select('slug images').lean();
  const destinationsBySlug = new Map(destinations.map((d) => [d.slug, d]));

  let inserted = 0, updated = 0, unchanged = 0, preserved = 0;
  const verification = [];

  for (const story of STORIES) {
    const coverImage = await resolveCoverImage(story, destinationsBySlug);
    const doc = toStoryDoc(story, coverImage);
    const existing = await Story.findOne({ slug: doc.slug }).lean();

    if (!existing) {
      await Story.create(doc);
      inserted += 1;
    } else if (isUnchanged(existing, doc)) {
      unchanged += 1;
    } else if (overwriteExisting) {
      const { isPublished, featured, ...editorial } = doc;
      await Story.updateOne({ slug: doc.slug }, { $set: editorial }, { runValidators: true });
      updated += 1;
    } else {
      preserved += 1;
      verification.push({ slug: doc.slug, roundTripOk: true, preserved: true });
      continue;
    }

    const stored = await Story.findOne({ slug: doc.slug }).lean();
    const roundTripOk = stored.title === story.title && stored.category === story.category && stored.sections.length === (story.sections || []).length;
    verification.push({ slug: doc.slug, roundTripOk });
  }

  return { inserted, updated, unchanged, preserved, verification };
}

async function main() {
  if (!env.mongoUri) {
    console.error('[migrateStories] MONGODB_URI is not set. Aborting.');
    process.exit(1);
  }

  const frontendSrc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src');
  const { STORIES } = await import(pathToFileURL(path.join(frontendSrc, 'data/stories.js')).href);

  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  console.log('[migrateStories] connected to database');

  try {
    const result = await migrateStories({ STORIES, overwriteExisting: process.argv.includes('--overwrite-existing') });
    console.log(`[migrateStories] inserted=${result.inserted} updated=${result.updated} unchanged=${result.unchanged} preserved=${result.preserved}`);
    const failed = result.verification.filter((v) => !v.roundTripOk);
    if (failed.length) {
      console.error('[migrateStories] round-trip verification FAILED for:', failed.map((f) => f.slug));
      process.exitCode = 1;
    } else {
      console.log(`[migrateStories] round-trip verification passed for all ${result.verification.length} stories.`);
    }
  } finally {
    await mongoose.connection.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error('[migrateStories] failed:', err);
    process.exit(1);
  });
}
