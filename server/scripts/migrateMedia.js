// Moves local catalogue images to Cloudinary. Dry run unless --apply is given.
// See docs/MEDIA_MIGRATION.md. Run from server/:
//
//   node scripts/migrateMedia.js                                  (dry run)
//   node scripts/migrateMedia.js --apply --target-db=<name>
//   node scripts/migrateMedia.js --rollback=<backup.json>         (proposal only)
//   node scripts/migrateMedia.js --rollback=<backup.json> --apply --target-db=<name>
//
// It never deletes files or Cloudinary assets and never touches external URLs.
// Catalogue image references are destinations.images[].url and
// stories.coverImage.url. It uses the driver's collections directly, so no
// Mongoose index or collection creation happens.
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

export const PUBLIC_ID_PREFIX = 'explore-pakistan/catalogue';
const MAX_ASSET_BYTES = 10 * 1024 * 1024;
const EXTENSIONS = new Set(['.webp', '.jpg', '.jpeg', '.png']);
const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_PUBLIC_DIR = path.resolve(SERVER_DIR, '../public');
const DEFAULT_BACKUP_DIR = path.join(SERVER_DIR, 'migration-backups');

// Only messages from this class are printed; library errors may embed secrets.
export class MigrationError extends Error {}

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const isInside = (root, target) => {
  const relative = path.relative(root, target);
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
};

// Mirrors how the web app resolves '/images/...': relative to public/.
export async function resolveLocalAsset(url, publicDir) {
  if (/^https?:\/\//i.test(url)) return { skip: 'external URL' };
  if (!url.startsWith('/images/') || /[\\?#\u0000-\u001F]/.test(url)) return { skip: 'not a plain /images/ path' };
  let decoded;
  try { decoded = decodeURIComponent(url); } catch { return { skip: 'invalid URL encoding' }; }
  const root = path.resolve(publicDir, 'images');
  const file = path.resolve(publicDir, `.${decoded}`);
  if (!isInside(root, file)) return { skip: 'outside public/images' };
  if (!EXTENSIONS.has(path.extname(file).toLowerCase())) return { skip: 'unsupported file type' };
  try {
    // Re-checked after following links.
    const real = await realpath(file);
    if (!isInside(await realpath(root), real)) return { skip: 'outside public/images' };
    const info = await stat(real);
    if (!info.isFile()) return { skip: 'not a file' };
    if (info.size > MAX_ASSET_BYTES) return { skip: 'file too large' };
    return { file: real, hash: sha256(await readFile(real)), bytes: info.size };
  } catch (err) {
    if (err.code === 'ENOENT') return { skip: 'file missing' };
    throw err;
  }
}

async function catalogueReferences(db) {
  const references = [];
  const destinations = await db.collection('destinations').find({}, { projection: { slug: 1, images: 1 } }).toArray();
  for (const doc of destinations) {
    (doc.images ?? []).forEach((image, index) => {
      if (typeof image?.url !== 'string' || !image.url) return;
      const before = { url: image.url };
      if (image.provider !== undefined) before.provider = image.provider;
      if (image.providerPublicId !== undefined) before.providerPublicId = image.providerPublicId;
      references.push({ collection: 'destinations', documentId: String(doc._id), slug: doc.slug, path: `images.${index}`, before });
    });
  }
  const stories = await db.collection('stories').find({}, { projection: { slug: 1, coverImage: 1 } }).toArray();
  for (const doc of stories) {
    const url = doc.coverImage?.url;
    if (typeof url !== 'string' || !url) continue;
    references.push({ collection: 'stories', documentId: String(doc._id), slug: doc.slug, path: 'coverImage', before: { url } });
  }
  return references;
}

export async function buildPlan(db, { publicDir = DEFAULT_PUBLIC_DIR } = {}) {
  const changes = [];
  const skipped = [];
  const assets = new Map();
  for (const reference of await catalogueReferences(db)) {
    const asset = await resolveLocalAsset(reference.before.url, publicDir);
    if (asset.skip) {
      skipped.push({ ...reference, reason: asset.skip });
      continue;
    }
    assets.set(asset.hash, { ...asset, publicId: `${PUBLIC_ID_PREFIX}/${asset.hash}` });
    changes.push({ ...reference, hash: asset.hash });
  }
  return { changes, skipped, assets };
}

// Compare-and-set: matches only while every recorded field still has the value
// in `from`, then writes `to`.
async function swap(db, change, from, to) {
  const filter = { _id: new mongoose.Types.ObjectId(change.documentId) };
  const $set = { updatedAt: new Date() };
  const $unset = {};
  for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const field = `${change.path}.${key}`;
    filter[field] = from[key] ?? null; // null also matches an absent field
    if (to[key] === undefined) $unset[field] = '';
    else $set[field] = to[key];
  }
  const update = Object.keys($unset).length ? { $set, $unset } : { $set };
  const result = await db.collection(change.collection).updateOne(filter, update);
  return result.modifiedCount === 1 ? 'updated' : 'conflict';
}

async function writeNewJson(file, data) {
  // 'wx' never overwrites an earlier backup.
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, { flag: 'wx' });
}

export function assertTarget(db, targetDb) {
  if (!targetDb) throw new MigrationError('--apply needs --target-db=<database name>.');
  if (targetDb !== db.databaseName) {
    throw new MigrationError(`--target-db=${targetDb} does not match the connected database "${db.databaseName}". Nothing was changed.`);
  }
}

/** `upload(buffer, publicId)` resolves to { url, publicId, bytes }. */
export async function applyPlan(db, plan, { targetDb, upload, backupDir = DEFAULT_BACKUP_DIR }) {
  assertTarget(db, targetDb);
  if (!plan.changes.length) return { outcomes: [], backupFile: null };

  // All uploads finish before the database is touched. Re-running is safe:
  // the same bytes always get the same public id.
  const uploaded = new Map();
  for (const [hash, asset] of plan.assets) {
    const buffer = await readFile(asset.file);
    if (sha256(buffer) !== hash) throw new MigrationError('A local file changed during the run. No database changes were made.');
    const result = await upload(buffer, asset.publicId);
    if (result.publicId !== asset.publicId || !result.url?.startsWith('https://') || (result.bytes !== undefined && result.bytes !== buffer.length)) {
      throw new MigrationError(`Unexpected upload result for ${asset.publicId}. No database changes were made.`);
    }
    uploaded.set(hash, result);
  }

  const entries = plan.changes.map((change) => {
    const after = { url: uploaded.get(change.hash).url };
    if (change.collection === 'destinations') {
      after.provider = 'cloudinary';
      after.providerPublicId = uploaded.get(change.hash).publicId;
    }
    return { ...change, after };
  });

  await mkdir(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `media-backup-${stamp}.json`);
  await writeNewJson(backupFile, { version: 1, database: db.databaseName, createdAt: new Date().toISOString(), entries });

  const outcomes = [];
  try {
    for (const entry of entries) {
      outcomes.push({ slug: entry.slug, path: entry.path, outcome: await swap(db, entry, entry.before, entry.after) });
    }
  } finally {
    await writeNewJson(backupFile.replace(/\.json$/, '.results.json'), { outcomes });
  }
  return { outcomes, backupFile };
}

function parseBackup(text) {
  const data = JSON.parse(text);
  const valid = data?.version === 1 && typeof data.database === 'string' && Array.isArray(data.entries)
    && data.entries.every((e) => ['destinations', 'stories'].includes(e.collection)
      && /^(images\.\d+|coverImage)$/.test(e.path) && /^[a-f0-9]{24}$/i.test(e.documentId)
      && [e.before, e.after].every((v) => typeof v?.url === 'string'
        && Object.keys(v).every((k) => ['url', 'provider', 'providerPublicId'].includes(k))));
  if (!valid) throw new MigrationError('The backup file is not a valid media backup.');
  return data;
}

// Without `apply` this only reports what would be restored.
export async function rollback(db, backupFile, { apply = false, targetDb } = {}) {
  const backup = parseBackup(await readFile(backupFile, 'utf8'));
  if (backup.database !== db.databaseName) {
    throw new MigrationError(`The backup is for database "${backup.database}", not "${db.databaseName}".`);
  }
  if (apply) assertTarget(db, targetDb);
  const outcomes = [];
  for (const entry of backup.entries) {
    let outcome = 'would restore';
    if (apply) outcome = await swap(db, entry, entry.after, entry.before);
    outcomes.push({ slug: entry.slug, path: entry.path, restoreUrl: entry.before.url, outcome });
  }
  return outcomes;
}

export function parseArgs(argv) {
  const options = { apply: false };
  for (const arg of argv) {
    const [name, ...rest] = arg.split('=');
    const value = rest.join('=');
    if (arg === '--apply') options.apply = true;
    else if (name === '--target-db' && value) options.targetDb = value;
    else if (name === '--rollback' && value) options.rollback = value;
    else if (name === '--backup-dir' && value) options.backupDir = value;
    else throw new MigrationError(`Unknown or incomplete argument: ${name}`);
  }
  return options;
}

async function cloudinaryUploader() {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env;
  if (!cloudName || !apiKey || !apiSecret) throw new MigrationError('Cloudinary credentials are not configured. Nothing was changed.');
  const { v2 } = await import('cloudinary');
  v2.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  return (buffer, publicId) => new Promise((resolve, reject) => {
    v2.uploader.upload_stream(
      { public_id: publicId, overwrite: false, resource_type: 'image' },
      (error, result) => (error
        ? reject(new MigrationError(`Cloudinary upload failed (HTTP ${Number(error.http_code) || 'unknown'}). No database changes were made.`))
        : resolve({ url: result.secure_url, publicId: result.public_id, bytes: result.bytes })),
    ).end(buffer);
  });
}

async function main() {
  await import('dotenv/config');
  const options = parseArgs(process.argv.slice(2));
  if (!process.env.MONGODB_URI) throw new MigrationError('MONGODB_URI is not set.');
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, autoIndex: false, autoCreate: false });
  try {
    const { db } = mongoose.connection;
    console.log(`[media] database: ${db.databaseName}`);
    // Refuse a wrong target before reading or uploading anything.
    if (options.apply) assertTarget(db, options.targetDb);

    if (options.rollback) {
      const outcomes = await rollback(db, options.rollback, options);
      console.log(JSON.stringify(outcomes, null, 2));
      if (!options.apply) console.log('[media] proposal only. Nothing was changed.');
      if (outcomes.some((o) => o.outcome === 'conflict')) process.exitCode = 1;
      return;
    }

    const plan = await buildPlan(db);
    console.log(`[media] ${plan.changes.length} references to move, ${plan.assets.size} unique files, ${plan.skipped.length} skipped`);
    for (const c of plan.changes) console.log(`  move ${c.collection}/${c.slug} ${c.path}: ${c.before.url} -> ${plan.assets.get(c.hash).publicId}`);
    for (const s of plan.skipped) console.log(`  skip ${s.collection}/${s.slug} ${s.path}: ${s.reason}`);
    if (!options.apply) {
      console.log('[media] dry run. Nothing was uploaded or changed.');
      return;
    }

    const { outcomes, backupFile } = await applyPlan(db, plan, { ...options, upload: await cloudinaryUploader() });
    const conflicts = outcomes.filter((o) => o.outcome !== 'updated');
    console.log(`[media] updated ${outcomes.length - conflicts.length}, conflicts ${conflicts.length}`);
    if (backupFile) console.log(`[media] backup: ${backupFile}`);
    if (conflicts.length) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(`[media] failed: ${err instanceof MigrationError ? err.message : `${err.name}${err.code ? ` (${err.code})` : ''}`}`);
    process.exit(1);
  });
}
