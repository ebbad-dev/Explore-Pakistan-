import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { AuditLog } from '../src/modules/admin/auditLog.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createUser({ email, password = 'password123', role = 'traveler', accountStatus = 'active' }) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name: 'Test User', email, passwordHash, emailVerified: true, role, accountStatus });
}

async function loginAgent(agent, email, password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

describe('Admin user management', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('GET /api/v1/admin/users', () => {
    it('requires authentication and admin role', async () => {
      expect((await request(app).get('/api/v1/admin/users')).status).toBe(401);

      await createUser({ email: 'traveler@example.com' });
      const agent = request.agent(app);
      await loginAgent(agent, 'traveler@example.com');
      expect((await agent.get('/api/v1/admin/users')).status).toBe(403);
    });

    it('filters by role, account status, and a name/email search', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      await createUser({ email: 'active-traveler@example.com', role: 'traveler', accountStatus: 'active' });
      await createUser({ email: 'suspended-traveler@example.com', role: 'traveler', accountStatus: 'suspended' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');

      const byRole = await agent.get('/api/v1/admin/users').query({ role: 'traveler' });
      expect(byRole.body.data.items).toHaveLength(2);

      const byStatus = await agent.get('/api/v1/admin/users').query({ accountStatus: 'suspended' });
      expect(byStatus.body.data.items).toHaveLength(1);
      expect(byStatus.body.data.items[0].email).toBe('suspended-traveler@example.com');

      const byQuery = await agent.get('/api/v1/admin/users').query({ q: 'active-traveler' });
      expect(byQuery.body.data.items).toHaveLength(1);
    });
  });

  describe('GET /api/v1/admin/users/:id', () => {
    it('returns a sanitized user and 404s for a nonexistent id', async () => {
      const admin = await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');

      const res = await agent.get(`/api/v1/admin/users/${traveler._id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe('traveler@example.com');
      expect(res.body.data.passwordHash).toBeUndefined();

      expect((await agent.get('/api/v1/admin/users/507f1f77bcf86cd799439011')).status).toBe(404);
      void admin;
    });
  });

  describe('PATCH /api/v1/admin/users/:id/status', () => {
    it('suspends and reactivates a traveler, logging each as a distinct audit action', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      let csrf = await getCsrf(agent);

      const suspend = await agent.patch(`/api/v1/admin/users/${traveler._id}/status`).set('x-csrf-token', csrf).send({ accountStatus: 'suspended' });
      expect(suspend.status).toBe(200);
      expect(suspend.body.data.accountStatus).toBe('suspended');
      expect(await AuditLog.countDocuments({ action: 'user.suspend', resourceId: traveler._id })).toBe(1);

      csrf = await getCsrf(agent);
      const reactivate = await agent.patch(`/api/v1/admin/users/${traveler._id}/status`).set('x-csrf-token', csrf).send({ accountStatus: 'active' });
      expect(reactivate.status).toBe(200);
      expect(reactivate.body.data.accountStatus).toBe('active');
      expect(await AuditLog.countDocuments({ action: 'user.reactivate', resourceId: traveler._id })).toBe(1);
    });

    it('rejects a suspended account on its next authenticated request', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      await createUser({ email: 'traveler@example.com' });

      const adminAgent = request.agent(app);
      await loginAgent(adminAgent, 'admin@example.com');

      const travelerAgent = request.agent(app);
      await loginAgent(travelerAgent, 'traveler@example.com');
      expect((await travelerAgent.get('/api/v1/users/me')).status).toBe(200);

      const target = await User.findOne({ email: 'traveler@example.com' });
      const csrf = await getCsrf(adminAgent);
      await adminAgent.patch(`/api/v1/admin/users/${target._id}/status`).set('x-csrf-token', csrf).send({ accountStatus: 'suspended' });

      const res = await travelerAgent.get('/api/v1/users/me');
      expect(res.status).toBe(403);
    });

    it('never allows an administrator to change their own account status', async () => {
      const admin = await createUser({ email: 'admin@example.com', role: 'admin' });
      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/users/${admin._id}/status`).set('x-csrf-token', csrf).send({ accountStatus: 'suspended' });
      expect(res.status).toBe(400);
      expect((await User.findById(admin._id)).accountStatus).toBe('active');
    });

    it('never allows suspending another administrator through this endpoint', async () => {
      await createUser({ email: 'admin1@example.com', role: 'admin' });
      const admin2 = await createUser({ email: 'admin2@example.com', role: 'admin' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin1@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/users/${admin2._id}/status`).set('x-csrf-token', csrf).send({ accountStatus: 'suspended' });
      expect(res.status).toBe(403);
      expect((await User.findById(admin2._id)).accountStatus).toBe('active');
    });

    it('rejects an attempt to also change role or any other field (.strict() schema)', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const traveler = await createUser({ email: 'traveler@example.com' });

      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');
      const csrf = await getCsrf(agent);

      const res = await agent.patch(`/api/v1/admin/users/${traveler._id}/status`).set('x-csrf-token', csrf).send({ accountStatus: 'suspended', role: 'admin' });
      expect(res.status).toBe(400);
      expect((await User.findById(traveler._id)).role).toBe('traveler');
    });

    it('404s for a nonexistent user and requires CSRF', async () => {
      await createUser({ email: 'admin@example.com', role: 'admin' });
      const agent = request.agent(app);
      await loginAgent(agent, 'admin@example.com');

      const csrf = await getCsrf(agent);
      expect((await agent.patch('/api/v1/admin/users/507f1f77bcf86cd799439011/status').set('x-csrf-token', csrf).send({ accountStatus: 'suspended' })).status).toBe(404);

      const traveler = await createUser({ email: 'traveler@example.com' });
      expect((await agent.patch(`/api/v1/admin/users/${traveler._id}/status`).send({ accountStatus: 'suspended' })).status).toBe(403); // no CSRF token
    });
  });
});
