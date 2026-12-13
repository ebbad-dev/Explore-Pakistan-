import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Supplier } from '../src/modules/suppliers/supplier.model.js';
import { SourceEvidence } from '../src/modules/evidence/sourceEvidence.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function loginAsAdmin(agent, email = 'admin@example.com') {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  await User.create({ name: 'Admin', email, passwordHash, emailVerified: true, role: 'admin' });
  const csrfToken = await getCsrf(agent);
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password: 'password123' });
}

async function loginAsTraveler(agent, email = 'traveler@example.com') {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  await User.create({ name: 'Traveler', email, passwordHash, emailVerified: true, role: 'traveler' });
  const csrfToken = await getCsrf(agent);
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password: 'password123' });
}

function validSupplierPayload(overrides = {}) {
  return {
    canonicalName: 'Adventure Hunza Tours',
    businessType: 'tour_operator',
    location: { province: 'Gilgit-Baltistan', district: 'Hunza', locality: 'Karimabad' },
    ...overrides,
  };
}

function supplierFixture(overrides = {}) {
  return Supplier.create(validSupplierPayload(overrides));
}

function validEvidencePayload(overrides = {}) {
  return {
    sourceType: 'official_business_website',
    sourceName: 'Adventure Hunza Tours official website',
    sourceUrl: 'https://adventurehunza.example.com/',
    observationDate: '2026-12-13T00:00:00.000Z',
    accessibilityStatus: 'accessible',
    verificationMethod: 'direct_page_inspection',
    ...overrides,
  };
}

describe('Admin supplier management (Phase 11A)', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Supplier.init(); await SourceEvidence.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('authorization', () => {
    it('rejects unauthenticated requests with 401', async () => {
      expect((await request(app).get('/api/v1/admin/suppliers')).status).toBe(401);
    });

    it('rejects a traveler with 403', async () => {
      const agent = request.agent(app);
      await loginAsTraveler(agent);
      expect((await agent.get('/api/v1/admin/suppliers')).status).toBe(403);
    });
  });

  it('creates a supplier with default, never-promoted statuses', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);

    const res = await agent.post('/api/v1/admin/suppliers').set('x-csrf-token', csrf).send(validSupplierPayload());
    expect(res.status).toBe(201);
    expect(res.body.data.identityStatus).toBe('not_independently_verified');
    expect(res.body.data.governmentRegistrationStatus).toBe('not_checked');
    expect(res.body.data.licenceStatus).toBe('not_checked');
    expect(res.body.data.partnershipStatus).toBe('no_agreement');
    expect(res.body.data.isPublished).toBe(false);
    expect(await AuditLog.countDocuments({ action: 'supplier.create' })).toBe(1);
  });

  it('rejects an invalid officialWebsite and an invalid enum value', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);

    expect((await agent.post('/api/v1/admin/suppliers').set('x-csrf-token', csrf)
      .send(validSupplierPayload({ officialWebsite: 'not-a-url' }))).status).toBe(400);

    expect((await agent.post('/api/v1/admin/suppliers').set('x-csrf-token', csrf)
      .send(validSupplierPayload({ businessType: 'not-a-real-type' }))).status).toBe(400);
  });

  it('rejects an attempt to set isPublished via the ordinary update schema (field not accepted there)', async () => {
    const supplier = await supplierFixture();
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    const csrf = await getCsrf(agent);

    const res = await agent.patch(`/api/v1/admin/suppliers/${supplier._id}`).set('x-csrf-token', csrf).send({ isPublished: true });
    expect(res.status).toBe(400); // rejected by the .strict() schema, not silently dropped
  });

  describe('a supplier with unknown government licence status cannot be represented as government-verified', () => {
    it('merely having a PATO-style association listing does not change governmentRegistrationStatus', async () => {
      const supplier = await supplierFixture({ governmentRegistrationStatus: 'not_checked' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      // Attaching evidence from a recognized_association source (like PATO)
      // must never, by itself, change governmentRegistrationStatus — only
      // an admin explicitly setting that field does.
      await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).set('x-csrf-token', csrf).send({
        newEvidence: {
          sourceType: 'recognized_association',
          sourceName: 'PATO Members Directory',
          sourceUrl: 'https://www.pato.org.pk/members-directory/',
          observationDate: '2026-12-13T00:00:00.000Z',
          accessibilityStatus: 'accessible',
          verificationMethod: 'direct_page_inspection',
        },
      });

      const refreshed = await Supplier.findById(supplier._id).lean();
      expect(refreshed.governmentRegistrationStatus).toBe('not_checked');
      expect(refreshed.evidenceRefs).toHaveLength(1);
    });

    it('merely having a live official website does not change governmentRegistrationStatus', async () => {
      const supplier = await supplierFixture();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      await agent.patch(`/api/v1/admin/suppliers/${supplier._id}`).set('x-csrf-token', csrf)
        .send({ officialWebsite: 'https://adventurehunza.example.com/' });

      const refreshed = await Supplier.findById(supplier._id).lean();
      expect(refreshed.governmentRegistrationStatus).toBe('not_checked');
    });

    it('an admin can explicitly record "unknown" (not_checked / not_independently_verified) without it reading as verified', async () => {
      const supplier = await supplierFixture();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/suppliers/${supplier._id}`).set('x-csrf-token', csrf)
        .send({ governmentRegistrationStatus: 'not_independently_verified' });
      expect(res.status).toBe(200);
      expect(res.body.data.governmentRegistrationStatus).toBe('not_independently_verified');
      expect(res.body.data.governmentRegistrationStatus).not.toBe('government_record_confirmed_current');
    });

    it('rejects a fabricated verified status value outright (not part of the enum)', async () => {
      const supplier = await supplierFixture();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/suppliers/${supplier._id}`).set('x-csrf-token', csrf)
        .send({ governmentRegistrationStatus: 'verified' });
      expect(res.status).toBe(400);
    });
  });

  describe('publishing safeguards (brief §13 — no automatic promotion between states)', () => {
    it('refuses to publish a supplier whose moderationState is not "approved"', async () => {
      const supplier = await supplierFixture({ moderationState: 'draft' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/suppliers/${supplier._id}/publish`).set('x-csrf-token', csrf).send({ isPublished: true });
      expect(res.status).toBe(409);
      expect(await Supplier.findById(supplier._id)).toMatchObject({ isPublished: false });
    });

    it('publishes once moderationState is "approved", and logs it distinctly', async () => {
      const supplier = await supplierFixture({ moderationState: 'approved' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/suppliers/${supplier._id}/publish`).set('x-csrf-token', csrf).send({ isPublished: true });
      expect(res.status).toBe(200);
      expect(res.body.data.isPublished).toBe(true);
      expect(await AuditLog.countDocuments({ action: 'supplier.publish' })).toBe(1);
    });

    it('identity being strongly_corroborated alone is not enough to publish without moderation approval', async () => {
      const supplier = await supplierFixture({ identityStatus: 'strongly_corroborated', moderationState: 'under_review' });
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/suppliers/${supplier._id}/publish`).set('x-csrf-token', csrf).send({ isPublished: true });
      expect(res.status).toBe(409);
    });

    it("the model's own schema hook refuses an isPublished=true write even bypassing the controller's explicit check", async () => {
      const supplier = await supplierFixture({ moderationState: 'draft' });
      supplier.isPublished = true;
      await expect(supplier.save()).rejects.toThrow(/approved/);
    });
  });

  describe('evidence reference integrity', () => {
    it('creates a new evidence record and attaches it in one call', async () => {
      const supplier = await supplierFixture();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).set('x-csrf-token', csrf)
        .send({ newEvidence: validEvidencePayload() });
      expect(res.status).toBe(201);
      expect(await SourceEvidence.countDocuments()).toBe(1);
      const refreshed = await Supplier.findById(supplier._id).lean();
      expect(refreshed.evidenceRefs).toHaveLength(1);
    });

    it('attaches an existing evidence record by id without duplicating it', async () => {
      const supplier = await supplierFixture();
      const evidence = await SourceEvidence.create(validEvidencePayload());
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).set('x-csrf-token', csrf)
        .send({ evidenceId: evidence._id.toString() });
      expect(res.status).toBe(201);
      expect(await SourceEvidence.countDocuments()).toBe(1); // reused, not duplicated

      // Attaching the same evidence again is idempotent, not a duplicate ref.
      const again = await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).set('x-csrf-token', csrf)
        .send({ evidenceId: evidence._id.toString() });
      expect(again.status).toBe(200);
      const refreshed = await Supplier.findById(supplier._id).lean();
      expect(refreshed.evidenceRefs).toHaveLength(1);
    });

    it('one evidence record can be attached to two different suppliers', async () => {
      const supplierA = await supplierFixture({ canonicalName: 'Supplier A' });
      const supplierB = await supplierFixture({ canonicalName: 'Supplier B' });
      const evidence = await SourceEvidence.create(validEvidencePayload());
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      await agent.post(`/api/v1/admin/suppliers/${supplierA._id}/evidence`).set('x-csrf-token', csrf).send({ evidenceId: evidence._id.toString() });
      await agent.post(`/api/v1/admin/suppliers/${supplierB._id}/evidence`).set('x-csrf-token', csrf).send({ evidenceId: evidence._id.toString() });

      expect(await SourceEvidence.countDocuments()).toBe(1);
      expect((await Supplier.findById(supplierA._id)).evidenceRefs).toHaveLength(1);
      expect((await Supplier.findById(supplierB._id)).evidenceRefs).toHaveLength(1);
    });

    it('detaches an evidence reference without deleting the evidence document', async () => {
      const supplier = await supplierFixture();
      const evidence = await SourceEvidence.create(validEvidencePayload());
      supplier.evidenceRefs.push(evidence._id);
      await supplier.save();

      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.delete(`/api/v1/admin/suppliers/${supplier._id}/evidence/${evidence._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(200);
      expect((await Supplier.findById(supplier._id)).evidenceRefs).toHaveLength(0);
      expect(await SourceEvidence.findById(evidence._id)).not.toBeNull(); // still exists
    });

    it('404s when detaching evidence that is not actually attached', async () => {
      const supplier = await supplierFixture();
      const evidence = await SourceEvidence.create(validEvidencePayload());
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.delete(`/api/v1/admin/suppliers/${supplier._id}/evidence/${evidence._id}`).set('x-csrf-token', csrf);
      expect(res.status).toBe(404);
    });

    it('rejects providing both evidenceId and newEvidence, and rejects providing neither', async () => {
      const supplier = await supplierFixture();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const evidence = await SourceEvidence.create(validEvidencePayload());
      expect((await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).set('x-csrf-token', csrf)
        .send({ evidenceId: evidence._id.toString(), newEvidence: validEvidencePayload() })).status).toBe(400);
      expect((await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).set('x-csrf-token', csrf)
        .send({})).status).toBe(400);
    });

    it('rejects a malformed source URL on evidence creation', async () => {
      const supplier = await supplierFixture();
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).set('x-csrf-token', csrf)
        .send({ newEvidence: validEvidencePayload({ sourceUrl: 'ftp://not-http.example.com' }) });
      expect(res.status).toBe(400);
    });
  });

  describe('licence-identifier discrepancy (Phase 10J SUP-005 pattern)', () => {
    it('preserves two disagreeing licence identifiers from different sources, neither silently dropped', async () => {
      const evidencePato = await SourceEvidence.create(validEvidencePayload({
        sourceType: 'recognized_association', sourceName: 'PATO listing', sourceUrl: 'https://www.pato.org.pk/members-directory/',
      }));
      const evidenceSite = await SourceEvidence.create(validEvidencePayload({ sourceName: 'Company website' }));

      const supplier = await supplierFixture({
        governmentRegistrationStatus: 'licence_identifier_discrepancy',
        licenceIdentifiers: [
          { value: 'ID-3540', sourceLabel: 'PATO (as stated)', evidenceRef: evidencePato._id },
          { value: 'ID-2540', sourceLabel: "Company's own website", evidenceRef: evidenceSite._id },
        ],
      });

      const refreshed = await Supplier.findById(supplier._id).lean();
      expect(refreshed.licenceIdentifiers).toHaveLength(2);
      expect(refreshed.licenceIdentifiers.map((l) => l.value)).toEqual(['ID-3540', 'ID-2540']);
      expect(refreshed.governmentRegistrationStatus).toBe('licence_identifier_discrepancy');
      expect(refreshed.licenceStatus).toBe('not_checked'); // current validity still not asserted either way
    });
  });

  describe('pagination and filters', () => {
    it('paginates and filters by businessType and q', async () => {
      await supplierFixture({ canonicalName: 'Hunza Tours Co', businessType: 'tour_operator' });
      await supplierFixture({ canonicalName: 'Serena Hotel', businessType: 'accommodation' });
      await supplierFixture({ canonicalName: 'Cafe De Hunza', businessType: 'restaurant' });

      const agent = request.agent(app);
      await loginAsAdmin(agent);

      const byType = await agent.get('/api/v1/admin/suppliers').query({ businessType: 'accommodation' });
      expect(byType.body.data.items).toHaveLength(1);
      expect(byType.body.data.items[0].canonicalName).toBe('Serena Hotel');

      const byQuery = await agent.get('/api/v1/admin/suppliers').query({ q: 'hunza' });
      expect(byQuery.body.data.items.map((s) => s.canonicalName).sort()).toEqual(['Cafe De Hunza', 'Hunza Tours Co']);

      const paged = await agent.get('/api/v1/admin/suppliers').query({ limit: 2, page: 1 });
      expect(paged.body.data.items).toHaveLength(2);
      expect(paged.body.data.pagination.total).toBe(3);
      expect(paged.body.data.pagination.totalPages).toBe(2);
    });

    it('rejects an invalid page/limit and an unknown filter value', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      expect((await agent.get('/api/v1/admin/suppliers').query({ limit: 500 })).status).toBe(400);
      expect((await agent.get('/api/v1/admin/suppliers').query({ businessType: 'spaceship' })).status).toBe(400);
    });
  });

  it('404s for a nonexistent id, requires CSRF on mutation', async () => {
    const agent = request.agent(app);
    await loginAsAdmin(agent);
    expect((await agent.get('/api/v1/admin/suppliers/507f1f77bcf86cd799439011')).status).toBe(404);
    expect((await agent.post('/api/v1/admin/suppliers').send(validSupplierPayload())).status).toBe(403);
  });

  it('requires authentication and admin role for every supplier and evidence route', async () => {
    const supplier = await supplierFixture();
    const agent = request.agent(app);
    await loginAsTraveler(agent);

    expect((await agent.get(`/api/v1/admin/suppliers/${supplier._id}`)).status).toBe(403);
    expect((await agent.patch(`/api/v1/admin/suppliers/${supplier._id}`).send({ canonicalName: 'x' })).status).toBe(403);
    expect((await agent.patch(`/api/v1/admin/suppliers/${supplier._id}/publish`).send({ isPublished: true })).status).toBe(403);
    expect((await agent.post(`/api/v1/admin/suppliers/${supplier._id}/evidence`).send({ newEvidence: validEvidencePayload() })).status).toBe(403);
    expect((await agent.delete(`/api/v1/admin/suppliers/${supplier._id}/evidence/507f1f77bcf86cd799439011`)).status).toBe(403);
  });
});
