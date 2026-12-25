import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb } from './dbTestHelper.js';
import {
  buildPlan, applyPlan, rollback, parseArgs, resolveLocalAsset, MigrationError,
} from '../scripts/migrateMedia.js';

let dir;
let publicDir;
let backupDir;
const upload = vi.fn(async (buffer, publicId) => ({ url: `https://res.cloudinary.com/demo/image/upload/${publicId}.webp`, publicId, bytes: buffer.length }));
const db = () => mongoose.connection.db;
const destinations = () => db().collection('destinations');
const stories = () => db().collection('stories');

async function seed() {
  await destinations().insertOne({
    slug: 'hunza',
    images: [
      { url: '/images/a.webp', alt: 'A', provider: 'local', providerPublicId: null, credit: 'Author · CC' },
      { url: 'https://example.com/x.jpg', alt: 'X' },
      { url: '/images/missing.webp', alt: 'M' },
    ],
  });
  await stories().insertOne({ slug: 's', coverImage: { url: '/images/a.webp', alt: 'A' } });
}
const read = async () => ({
  images: (await destinations().findOne({ slug: 'hunza' })).images,
  cover: (await stories().findOne({ slug: 's' })).coverImage,
});

beforeAll(async () => {
  await startTestDb();
  dir = await mkdtemp(path.join(os.tmpdir(), 'media-'));
  publicDir = path.join(dir, 'public');
  await mkdir(path.join(publicDir, 'images'), { recursive: true });
  await writeFile(path.join(publicDir, 'images', 'a.webp'), 'image-bytes');
  await writeFile(path.join(publicDir, 'secret.webp'), 'not an image reference');
}, 180_000);
afterAll(async () => { await stopTestDb(); await rm(dir, { recursive: true, force: true }); });
beforeEach(async () => {
  // Native collections are not registered with Mongoose, so clear them here.
  await Promise.all([destinations().deleteMany({}), stories().deleteMany({})]);
  upload.mockClear();
  backupDir = await mkdtemp(path.join(dir, 'backup-'));
  await seed();
});

const plan = () => buildPlan(db(), { publicDir });
const apply = async () => applyPlan(db(), await plan(), { targetDb: db().databaseName, upload, backupDir });

describe('media migration', () => {
  it('plans without writing, deduplicates by content and skips external or missing files', async () => {
    const before = await read();
    const result = await plan();
    expect(result.changes).toHaveLength(2);
    expect(result.assets.size).toBe(1);
    expect(result.skipped.map((s) => s.reason).sort()).toEqual(['external URL', 'file missing']);
    expect(await read()).toEqual(before);
    expect(upload).not.toHaveBeenCalled();
  });

  it.each(['/images/../secret.webp', '/images/%2e%2e/secret.webp', '/secret.webp', '//host/a.webp', '/images/a.svg'])(
    'refuses to resolve %s',
    async (url) => { expect((await resolveLocalAsset(url, publicDir)).skip).toBeTruthy(); },
  );

  it.each([undefined, 'some-other-db'])('does nothing for target %j', async (targetDb) => {
    await expect(applyPlan(db(), await plan(), { targetDb, upload, backupDir })).rejects.toThrow(MigrationError);
    expect(upload).not.toHaveBeenCalled();
  });

  it('updates only matched local references, is idempotent, and can be rolled back', async () => {
    const original = await read();
    const { outcomes, backupFile } = await apply();
    expect(outcomes.map((o) => o.outcome)).toEqual(['updated', 'updated']);
    expect(upload).toHaveBeenCalledTimes(1);

    const migrated = await read();
    expect(migrated.images[0]).toMatchObject({ provider: 'cloudinary', alt: 'A', credit: 'Author · CC' });
    expect(migrated.images[0].url).toBe(migrated.cover.url);
    expect(migrated.images.slice(1)).toEqual(original.images.slice(1));
    expect(JSON.parse(await readFile(backupFile, 'utf8')).entries).toHaveLength(2);

    expect((await apply()).outcomes).toEqual([]);
    expect(upload).toHaveBeenCalledTimes(1);

    const proposal = await rollback(db(), backupFile);
    expect(proposal.map((o) => o.outcome)).toEqual(['would restore', 'would restore']);
    expect(await read()).toEqual(migrated);

    await rollback(db(), backupFile, { apply: true, targetDb: db().databaseName });
    expect(await read()).toEqual(original);
  });

  it('does not overwrite a reference edited after planning', async () => {
    const stale = await plan();
    await stories().updateOne({ slug: 's' }, { $set: { 'coverImage.url': '/images/edited.webp' } });
    const { outcomes } = await applyPlan(db(), stale, { targetDb: db().databaseName, upload, backupDir });
    expect(outcomes.map((o) => o.outcome)).toEqual(['updated', 'conflict']);
    expect((await read()).cover.url).toBe('/images/edited.webp');
  });

  it('leaves the database alone when an upload fails', async () => {
    const before = await read();
    const failing = async () => { throw new MigrationError('upload failed'); };
    await expect(applyPlan(db(), await plan(), { targetDb: db().databaseName, upload: failing, backupDir })).rejects.toThrow();
    expect(await read()).toEqual(before);
  });

  it('rejects unknown arguments so a typo cannot change behaviour', () => {
    expect(parseArgs([])).toEqual({ apply: false });
    expect(() => parseArgs(['--aply'])).toThrow(MigrationError);
  });
});
