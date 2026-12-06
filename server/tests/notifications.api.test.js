import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Notification } from '../src/modules/notifications/notification.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createUser({ email, name = 'User' }) {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  return User.create({ name, email, passwordHash, emailVerified: true });
}

async function loginAgent(agent, email) {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password: 'password123' });
}

async function makeNotification(userId, overrides = {}) {
  return Notification.create({
    userId, type: 'booking.received', title: 'Inquiry received',
    message: 'We have received your inquiry.', resourceType: 'BookingRequest',
    ...overrides,
  });
}

describe('Notifications API', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Notification.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  describe('GET /notifications', () => {
    it('requires authentication', async () => {
      expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
    });

    it('lists only the current user\'s notifications, with an unread count', async () => {
      const a = await createUser({ email: 'a@example.com' });
      const b = await createUser({ email: 'b@example.com' });
      await makeNotification(a._id);
      await makeNotification(a._id, { readAt: new Date() });
      await makeNotification(b._id);

      const agent = request.agent(app);
      await loginAgent(agent, 'a@example.com');
      const res = await agent.get('/api/v1/notifications');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(2);
      expect(res.body.data.unreadCount).toBe(1);
    });

    it('filters to unread only', async () => {
      const a = await createUser({ email: 'a@example.com' });
      await makeNotification(a._id);
      await makeNotification(a._id, { readAt: new Date() });

      const agent = request.agent(app);
      await loginAgent(agent, 'a@example.com');
      const res = await agent.get('/api/v1/notifications').query({ unreadOnly: 'true' });
      expect(res.body.data.items).toHaveLength(1);
    });
  });

  describe('PATCH /notifications/:id/read', () => {
    it('marks a notification read, idempotently, and never another user\'s', async () => {
      const a = await createUser({ email: 'a@example.com' });
      const b = await createUser({ email: 'b@example.com' });
      const n = await makeNotification(a._id);
      const nb = await makeNotification(b._id);

      const agent = request.agent(app);
      await loginAgent(agent, 'a@example.com');
      let csrf = await getCsrf(agent);

      const first = await agent.patch(`/api/v1/notifications/${n._id}/read`).set('x-csrf-token', csrf);
      expect(first.status).toBe(200);
      expect(first.body.data.readAt).toBeTruthy();

      csrf = await getCsrf(agent);
      const again = await agent.patch(`/api/v1/notifications/${n._id}/read`).set('x-csrf-token', csrf);
      expect(again.status).toBe(200);
      expect(again.body.data.readAt).toBe(first.body.data.readAt); // unchanged, not re-stamped

      csrf = await getCsrf(agent);
      const other = await agent.patch(`/api/v1/notifications/${nb._id}/read`).set('x-csrf-token', csrf);
      expect(other.status).toBe(404);
    });

    it('requires CSRF', async () => {
      const a = await createUser({ email: 'a@example.com' });
      const n = await makeNotification(a._id);
      const agent = request.agent(app);
      await loginAgent(agent, 'a@example.com');
      expect((await agent.patch(`/api/v1/notifications/${n._id}/read`)).status).toBe(403);
    });
  });

  describe('POST /notifications/read-all', () => {
    it('marks every unread notification for the current user read, and no one else\'s', async () => {
      const a = await createUser({ email: 'a@example.com' });
      const b = await createUser({ email: 'b@example.com' });
      await makeNotification(a._id);
      await makeNotification(a._id);
      await makeNotification(b._id);

      const agent = request.agent(app);
      await loginAgent(agent, 'a@example.com');
      const csrf = await getCsrf(agent);
      const res = await agent.post('/api/v1/notifications/read-all').set('x-csrf-token', csrf);
      expect(res.status).toBe(200);

      expect(await Notification.countDocuments({ userId: a._id, readAt: null })).toBe(0);
      expect(await Notification.countDocuments({ userId: b._id, readAt: null })).toBe(1);
    });
  });
});
