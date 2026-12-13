import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { Supplier } from '../src/modules/suppliers/supplier.model.js';

const app = createApp();

async function createPublishedSupplier(overrides = {}) {
  const supplier = await Supplier.create({
    canonicalName: 'Adventure Hunza Tours',
    businessType: 'tour_operator',
    location: { province: 'Gilgit-Baltistan', district: 'Hunza', locality: 'Karimabad', destinationSlug: 'hunza' },
    moderationState: 'approved',
    internalNotes: 'Contacted via WhatsApp on 2026-12-01; owner confirmed details verbally.',
    ...overrides,
  });
  supplier.isPublished = true;
  await supplier.save();
  return supplier;
}

async function createDraftSupplier(overrides = {}) {
  return Supplier.create({
    canonicalName: 'Unapproved Draft Operator',
    businessType: 'tour_operator',
    location: { province: 'Gilgit-Baltistan', district: 'Hunza' },
    ...overrides,
  });
}

beforeAll(async () => { await startTestDb(); });
afterAll(async () => { await stopTestDb(); });
beforeEach(async () => { await clearTestDb(); });

describe('GET /api/v1/suppliers (public)', () => {
  it('returns only published suppliers, never drafts', async () => {
    await createPublishedSupplier();
    await createDraftSupplier();

    const res = await request(app).get('/api/v1/suppliers');
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].canonicalName).toBe('Adventure Hunza Tours');
  });

  it('never exposes internalNotes, evidenceRefs, moderationState or publicationEligibility', async () => {
    await createPublishedSupplier();
    const res = await request(app).get('/api/v1/suppliers');
    const item = res.body.data.items[0];
    expect(item.internalNotes).toBeUndefined();
    expect(item.evidenceRefs).toBeUndefined();
    expect(item.moderationState).toBeUndefined();
    expect(item.publicationEligibility).toBeUndefined();
  });

  it('never exposes a social profile that was not independently verified', async () => {
    await createPublishedSupplier({
      publicSocialProfiles: [
        { platform: 'facebook', handleOrUrl: 'https://facebook.com/unverified', independentlyVerified: false },
        { platform: 'instagram', handleOrUrl: 'https://instagram.com/verified', independentlyVerified: true },
      ],
    });
    const res = await request(app).get('/api/v1/suppliers');
    const profiles = res.body.data.items[0].publicSocialProfiles;
    expect(profiles).toHaveLength(1);
    expect(profiles[0].handleOrUrl).toBe('https://instagram.com/verified');
  });

  it('never exposes a licence identifier\'s raw evidenceRef', async () => {
    await createPublishedSupplier({
      licenceIdentifiers: [{ value: 'ID-1234', sourceLabel: 'PATO directory' }],
    });
    const res = await request(app).get('/api/v1/suppliers');
    const identifiers = res.body.data.items[0].licenceIdentifiers;
    expect(identifiers).toEqual([{ value: 'ID-1234', sourceLabel: 'PATO directory' }]);
  });

  it('filters by businessType, destination and search text', async () => {
    await createPublishedSupplier({ canonicalName: 'Hunza Tours', businessType: 'tour_operator', location: { destinationSlug: 'hunza' } });
    await createPublishedSupplier({ canonicalName: 'Skardu Lodge', businessType: 'accommodation', location: { destinationSlug: 'skardu' } });

    const byType = await request(app).get('/api/v1/suppliers').query({ businessType: 'accommodation' });
    expect(byType.body.data.items.map((i) => i.canonicalName)).toEqual(['Skardu Lodge']);

    const byDestination = await request(app).get('/api/v1/suppliers').query({ destination: 'hunza' });
    expect(byDestination.body.data.items.map((i) => i.canonicalName)).toEqual(['Hunza Tours']);

    const byQuery = await request(app).get('/api/v1/suppliers').query({ q: 'Skardu' });
    expect(byQuery.body.data.items.map((i) => i.canonicalName)).toEqual(['Skardu Lodge']);
  });

  it('paginates correctly', async () => {
    for (let i = 0; i < 3; i += 1) {
      await createPublishedSupplier({ canonicalName: `Operator ${i}` });
    }
    const res = await request(app).get('/api/v1/suppliers').query({ limit: 2, page: 1 });
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.pagination).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
  });

  it('rejects an invalid businessType filter with 400', async () => {
    const res = await request(app).get('/api/v1/suppliers').query({ businessType: 'not-a-real-type' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/v1/suppliers/:id (public)', () => {
  it('returns a published supplier with the safe projection', async () => {
    const supplier = await createPublishedSupplier();
    const res = await request(app).get(`/api/v1/suppliers/${supplier._id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.canonicalName).toBe('Adventure Hunza Tours');
    expect(res.body.data.internalNotes).toBeUndefined();
  });

  it('404s for a draft supplier instead of leaking that it exists', async () => {
    const draft = await createDraftSupplier();
    const res = await request(app).get(`/api/v1/suppliers/${draft._id}`);
    expect(res.status).toBe(404);
  });

  it('404s for a genuinely nonexistent id, indistinguishably from a draft', async () => {
    const res = await request(app).get('/api/v1/suppliers/507f1f77bcf86cd799439011');
    expect(res.status).toBe(404);
  });

  it('400s on a malformed id rather than throwing a raw CastError', async () => {
    const res = await request(app).get('/api/v1/suppliers/not-an-object-id');
    expect(res.status).toBe(400);
  });
});
