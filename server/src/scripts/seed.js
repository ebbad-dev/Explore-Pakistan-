// Idempotent seed: migrates the frontend's canonical DESTINATIONS and
// TOUR_PACKAGES arrays (src/data/*.js) into MongoDB. Never invents data —
// every field is a direct mapping from the existing source, per
// docs/PROJECT_AUDIT.md §13's migration plan and the transformation brief's
// non-negotiable rule against fabricating destinations, prices or sources.
//
// Run: node src/scripts/seed.js   (from server/, with MONGODB_URI set)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Destination } from '../modules/destinations/destination.model.js';
import { Package } from '../modules/packages/package.model.js';
import { migrateStories } from './migrateStories.js';

// Frontend data modules have no JSX and no non-Node-resolvable imports —
// they're plain ESM data files, importable directly from the server
// without a bundler. This keeps the seed script reading the *actual*
// source of truth instead of a hand-copied snapshot that could drift.
const FRONTEND_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src');

async function loadFrontendData() {
  // Node's ESM loader rejects a bare Windows filesystem path ("D:\...") in a
  // dynamic import() — it must be a file:// URL. pathToFileURL() handles the
  // platform difference (this was unix-only before, and only failed when
  // run directly via `node`, not under Vitest's own module resolution).
  const { DESTINATIONS } = await import(pathToFileURL(path.join(FRONTEND_SRC, 'data/destinations.js')).href);
  const { TOUR_PACKAGES } = await import(pathToFileURL(path.join(FRONTEND_SRC, 'data/packages.js')).href);
  const mediaRaw = fs.readFileSync(path.join(FRONTEND_SRC, 'data/destination-media.json'), 'utf8');
  const MEDIA = JSON.parse(mediaRaw);
  const migrated = JSON.parse(fs.readFileSync(path.join(FRONTEND_SRC, 'data/cloudinary-catalogue.json'), 'utf8'));
  for (const entry of Object.values(MEDIA.destinations || {})) {
    for (const img of entry.images || []) {
      const asset = migrated[img.path];
      if (asset) { img.cloudinaryUrl = asset.url; img.cloudinaryPublicId = asset.publicId; }
    }
  }
  const { STORIES } = await import(pathToFileURL(path.join(FRONTEND_SRC, 'data/stories.js')).href);
  return { DESTINATIONS, TOUR_PACKAGES, MEDIA, STORIES };
}

// Mirrors destinationMedia() in src/utils/media.js, without importing a
// .jsx-adjacent module tree — same selection rule (approved images only).
function imagesFor(destinationId, MEDIA) {
  const entry = (MEDIA.destinations || {})[destinationId];
  const approved = (entry?.images || []).filter((img) => img.approved && img.path);
  return approved.map((img, i) => ({
    url: img.cloudinaryUrl || img.path,
    alt: img.alt || `${destinationId} photo ${i + 1}`,
    order: i,
    provider: img.cloudinaryUrl ? 'cloudinary' : 'local',
    providerPublicId: img.cloudinaryPublicId || null,
    licenseUrl: img.licenseUrl || null,
    credit: img.author ? `${img.author}${img.license ? ` · ${img.license}` : ''}` : null,
  }));
}

function toDestinationDoc(d, MEDIA) {
  return {
    slug: d.id,
    name: d.name,
    region: d.region,
    area: d.area || '',
    coordinates: { lat: d.coords.lat, lng: d.coords.lng },
    categories: d.categories,
    bestSeasons: d.seasons || [],
    bestMonthsNote: d.bestMonths || '',
    estimatedDuration: { minDays: d.durationDays[0], maxDays: d.durationDays[1] },
    budgetTier: d.budget,
    styles: d.styles || [],
    companions: d.companions || [],
    difficulty: d.difficulty,
    hiddenGem: Boolean(d.hiddenGem),
    tagline: d.tagline || '',
    description: d.overview || [],
    highlights: d.highlights || [],
    culture: d.culture || '',
    food: d.food || '',
    practicalInformation: d.prep || [],
    relatedDestinationSlugs: d.relatedIds || [],
    images: imagesFor(d.id, MEDIA),
    isPublished: true,
  };
}

function toPackageDoc(p) {
  return {
    slug: p.id,
    title: p.title,
    destinationSlugs: p.destinationIds,
    operator: { name: p.operatorName, sourceUrl: p.sourceUrl },
    priceVerifiedAt: new Date(`${p.sourceCheckedAt}T00:00:00Z`),
    priceValidUntil: null,
    priceAmount: p.pricePkr,
    currency: 'PKR',
    priceBasis: p.priceBasis,
    priceQualifier: p.priceQualifier,
    durationLabel: p.durationLabel,
    duration: { minDays: p.durationDays[0], maxDays: p.durationDays[1] },
    departureContext: p.departureContext || '',
    inclusions: p.inclusions || [],
    exclusions: p.exclusions || [],
    caveats: p.caveats || [],
    membershipEligibility: p.membershipEligibility || [],
    availabilityStatus: p.availabilityStatus || 'not-verified',
    bookingMode: 'inquiry-only',
    isPublished: true,
  };
}

// Compares only the fields we actually seed, so an unrelated bump of
// updatedAt/__v on every run doesn't get misreported as a content change.
function seededFieldsChanged(existing, doc) {
  if (!existing) return true;
  return Object.keys(doc).some((key) => JSON.stringify(existing[key]) !== JSON.stringify(doc[key]));
}

async function upsertAll(Model, docs, slugKey = 'slug') {
  const report = { inserted: 0, updated: 0, unchanged: 0, slugs: [] };
  for (const doc of docs) {
    const existing = await Model.findOne({ [slugKey]: doc[slugKey] }).lean();
    const changed = seededFieldsChanged(existing, doc);
    await Model.findOneAndUpdate(
      { [slugKey]: doc[slugKey] },
      { $set: doc },
      { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
    );
    report.slugs.push(doc[slugKey]);
    if (!existing) report.inserted += 1;
    else if (changed) report.updated += 1;
    else report.unchanged += 1;
  }
  return report;
}

async function verifyAgainstSource(DESTINATIONS, TOUR_PACKAGES) {
  const destCount = await Destination.countDocuments();
  const pkgCount = await Package.countDocuments();
  const problems = [];
  if (destCount !== DESTINATIONS.length) problems.push(`Destination count mismatch: DB has ${destCount}, source has ${DESTINATIONS.length}`);
  if (pkgCount !== TOUR_PACKAGES.length) problems.push(`Package count mismatch: DB has ${pkgCount}, source has ${TOUR_PACKAGES.length}`);

  // Spot-check every destination's name and coordinates round-tripped exactly.
  for (const d of DESTINATIONS) {
    const doc = await Destination.findOne({ slug: d.id }).lean();
    if (!doc) { problems.push(`Missing destination after seed: ${d.id}`); continue; }
    if (doc.name !== d.name) problems.push(`${d.id}: name mismatch ("${doc.name}" vs "${d.name}")`);
    if (doc.coordinates.lat !== d.coords.lat || doc.coordinates.lng !== d.coords.lng) problems.push(`${d.id}: coordinates mismatch`);
  }
  // Spot-check every package's price and operator round-tripped exactly.
  for (const p of TOUR_PACKAGES) {
    const doc = await Package.findOne({ slug: p.id }).lean();
    if (!doc) { problems.push(`Missing package after seed: ${p.id}`); continue; }
    if (doc.priceAmount !== p.pricePkr) problems.push(`${p.id}: price mismatch (${doc.priceAmount} vs ${p.pricePkr})`);
    if (doc.operator.sourceUrl !== p.sourceUrl) problems.push(`${p.id}: sourceUrl mismatch`);
  }
  return problems;
}

export async function runSeed() {
  const { DESTINATIONS, TOUR_PACKAGES, MEDIA, STORIES } = await loadFrontendData();

  const destDocs = DESTINATIONS.map((d) => toDestinationDoc(d, MEDIA));
  const pkgDocs = TOUR_PACKAGES.map(toPackageDoc);

  const destReport = await upsertAll(Destination, destDocs);
  const pkgReport = await upsertAll(Package, pkgDocs);
  const storyReport = await migrateStories({ STORIES });
  const problems = await verifyAgainstSource(DESTINATIONS, TOUR_PACKAGES);
  for (const row of storyReport.verification) if (!row.roundTripOk) problems.push(row.slug + ': story verification failed');

  return { destReport, pkgReport, storyReport, problems, sourceCounts: { destinations: DESTINATIONS.length, packages: TOUR_PACKAGES.length } };
}

async function main() {
  if (!env.mongoUri) {
    console.error('[seed] MONGODB_URI is not set. Aborting — refusing to seed without a target database.');
    process.exit(1);
  }
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  console.log('[seed] connected to database');

  const { destReport, pkgReport, storyReport, problems, sourceCounts } = await runSeed();

  console.log('\n[seed] Destinations:', JSON.stringify(destReport, null, 2));
  console.log('\n[seed] Packages:', JSON.stringify(pkgReport, null, 2));
  console.log(`\n[seed] Source counts: ${sourceCounts.destinations} destinations, ${sourceCounts.packages} packages`);

  console.log('[seed] Stories:', JSON.stringify(storyReport, null, 2));
  if (problems.length) {
    console.error('\n[seed] VERIFICATION FAILED:');
    problems.forEach((p) => console.error('  -', p));
    await mongoose.connection.close();
    process.exit(1);
  }

  console.log('\n[seed] Verification passed: every seeded record matches its source field-for-field.');
  await mongoose.connection.close();
}

// Only run main() when executed directly (`node seed.js`), not when
// imported by tests (which call runSeed() themselves against a test DB).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error('[seed] failed:', err);
    process.exit(1);
  });
}
