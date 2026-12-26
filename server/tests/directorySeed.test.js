import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { Supplier, BUSINESS_TYPE_IDS } from '../src/modules/suppliers/supplier.model.js';
import { SourceEvidence } from '../src/modules/evidence/sourceEvidence.model.js';
import { DIRECTORY, ensureDirectory } from '../src/services/directorySeed.js';

const quiet = { log: () => {} };
const app = createApp();

describe('ensureDirectory', () => {
  beforeAll(async () => { await startTestDb(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('lists every entry once, covering every business type, with no partnership claimed', async () => {
    expect(await ensureDirectory(quiet)).toBe(DIRECTORY.length);
    expect(await Supplier.countDocuments({ isPublished: true })).toBe(DIRECTORY.length);
    expect(new Set(DIRECTORY.map((e) => `${e.type}:${e.name}`)).size).toBe(DIRECTORY.length);
    for (const type of BUSINESS_TYPE_IDS) expect(DIRECTORY.some((e) => e.type === type)).toBe(true);
    expect(await Supplier.countDocuments({ partnershipStatus: { $ne: 'no_agreement' } })).toBe(0);
  });

  it('backs each listing with the official page it came from, plus any independent source', async () => {
    await ensureDirectory(quiet);
    const altit = await Supplier.findOne({ canonicalName: 'Serena Altit Fort Residence' }).populate('evidenceRefs').lean();
    expect(altit.identityStatus).toBe('partially_corroborated');
    expect(altit.evidenceRefs.map((r) => r.sourceType)).toEqual(['official_business_website', 'other']);
    expect(altit.evidenceRefs.every((r) => r.verificationMethod === 'direct_page_inspection')).toBe(true);
    const bookme = await Supplier.findOne({ canonicalName: 'Bookme' }).lean();
    expect(bookme.identityStatus).toBe('single_source_only');
    // Shared second sources are stored once.
    expect(await SourceEvidence.countDocuments({ sourceUrl: 'https://en.wikipedia.org/wiki/Serena_Hotels' })).toBe(1);
  });

  it('does not link a site that carries unrelated injected content', async () => {
    await ensureDirectory(quiet);
    const raikot = await Supplier.findOne({ canonicalName: 'Raikot Sarai' }).lean();
    expect(raikot.officialWebsite).toBe('');
    expect(raikot.publicContactMethods.phone.length).toBeGreaterThan(0);
  });

  it('is idempotent and leaves an admin edit, rename or unpublish alone', async () => {
    await ensureDirectory(quiet);
    await Supplier.updateOne({ canonicalName: 'Jasmine Tours' }, { $set: { canonicalName: 'Jasmine Tours & Treks' } });
    await Supplier.updateOne({ canonicalName: 'Bookme' }, { $set: { isPublished: false } });
    expect(await ensureDirectory(quiet)).toBe(0);
    expect(await Supplier.countDocuments()).toBe(DIRECTORY.length);
    expect(await Supplier.exists({ canonicalName: 'Jasmine Tours' })).toBeNull();
    expect((await Supplier.findOne({ canonicalName: 'Bookme' })).isPublished).toBe(false);
  });

  it('serves the listings through the public directory without internal notes', async () => {
    await ensureDirectory(quiet);
    const res = await request(app).get('/api/v1/suppliers?businessType=accommodation');
    expect(res.status).toBe(200);
    const names = JSON.stringify(res.body.data);
    expect(names).toContain('Serena Shigar Fort');
    expect(names).not.toContain('Directory seed');
  });
});
