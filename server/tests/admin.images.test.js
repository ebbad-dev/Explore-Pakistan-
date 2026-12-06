import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';
import { _resetImageProviderForTests } from '../src/services/images/index.js';

const app = createApp();

// A real, minimal 1x1 transparent PNG — enough for file-type's magic-byte
// sniffing to genuinely recognize it as image/png, not just a renamed file.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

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

describe('Admin image management', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Destination.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetImageProviderForTests(); delete process.env.CLOUDINARY_CLOUD_NAME; });

  describe('authorization', () => {
    it('rejects unauthenticated and non-admin upload attempts', async () => {
      expect((await request(app).post('/api/v1/admin/images')).status).toBe(401);

      const agent = request.agent(app);
      await loginAsTraveler(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/admin/images').set('x-csrf-token', csrf).attach('image', TINY_PNG, 'photo.png');
      expect(res.status).toBe(403);
    });

    it('requires CSRF on upload and delete', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      expect((await agent.post('/api/v1/admin/images').attach('image', TINY_PNG, 'photo.png')).status).toBe(403);
      expect((await agent.delete('/api/v1/admin/images').query({ publicId: 'x' })).status).toBe(403);
    });
  });

  describe('POST /api/v1/admin/images', () => {
    it('never fakes a successful upload when Cloudinary is not configured', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/admin/images').set('x-csrf-token', csrf).attach('image', TINY_PNG, 'photo.png');
      expect(res.status).toBe(503);
      expect(res.body.message).toMatch(/not configured/i);
    });

    it('rejects a file whose real content is not an accepted image format, even with an image-looking filename', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const fakeImage = Buffer.from('this is not actually an image, just text pretending to be one');
      const res = await agent.post('/api/v1/admin/images').set('x-csrf-token', csrf).attach('image', fakeImage, 'totally-a-photo.png');
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/JPEG, PNG or WebP/i);
    });

    it('rejects a request with no file attached', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.post('/api/v1/admin/images').set('x-csrf-token', csrf);
      expect(res.status).toBe(400);
    });

    it('enforces the upload size limit', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const oversized = Buffer.alloc(6 * 1024 * 1024, 0);
      const res = await agent.post('/api/v1/admin/images').set('x-csrf-token', csrf).attach('image', oversized, 'huge.png');
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/smaller than/i);
    });

    it('does not record an audit log entry for a rejected upload', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      await agent.post('/api/v1/admin/images').set('x-csrf-token', csrf).attach('image', Buffer.from('not an image'), 'fake.png');
      expect(await AuditLog.countDocuments({ action: 'image.upload' })).toBe(0);
    });
  });

  describe('DELETE /api/v1/admin/images', () => {
    it('refuses to delete an image still attached to a destination', async () => {
      await Destination.create({
        slug: 'fixture', name: 'Fixture', region: 'punjab', coordinates: { lat: 31.5, lng: 74.3 },
        categories: ['city'], estimatedDuration: { minDays: 1, maxDays: 2 },
        images: [{ url: 'https://res.cloudinary.com/demo/image/upload/x.jpg', alt: 'A photo', provider: 'cloudinary', providerPublicId: 'explore-pakistan/abc123' }],
      });

      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.delete('/api/v1/admin/images').query({ publicId: 'explore-pakistan/abc123' }).set('x-csrf-token', csrf);
      expect(res.status).toBe(409);
    });

    it('fails honestly (not a fake success) when Cloudinary is not configured, for an unreferenced image', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);

      const res = await agent.delete('/api/v1/admin/images').query({ publicId: 'explore-pakistan/not-referenced' }).set('x-csrf-token', csrf);
      expect(res.status).toBe(503);
    });

    it('requires a publicId', async () => {
      const agent = request.agent(app);
      await loginAsAdmin(agent);
      const csrf = await getCsrf(agent);
      const res = await agent.delete('/api/v1/admin/images').set('x-csrf-token', csrf);
      expect(res.status).toBe(400);
    });
  });
});
