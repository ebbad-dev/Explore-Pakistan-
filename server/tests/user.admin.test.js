import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

async function createUser({ email, password = 'password123', role = 'traveler' }) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name: 'Test User', email, passwordHash, emailVerified: true, role });
}

async function loginAgent(agent, email, password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

describe('GET /api/v1/users (admin-only)', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/v1/users');
    expect(res.status).toBe(401);
  });

  it('rejects a non-admin (traveler) with 403', async () => {
    await createUser({ email: 'traveler@example.com', role: 'traveler' });
    const agent = request.agent(app);
    await loginAgent(agent, 'traveler@example.com');

    const res = await agent.get('/api/v1/users');
    expect(res.status).toBe(403);
  });

  it('allows an admin and returns a sanitized, paginated list', async () => {
    await createUser({ email: 'admin@example.com', role: 'admin' });
    await createUser({ email: 'traveler1@example.com', role: 'traveler' });
    await createUser({ email: 'traveler2@example.com', role: 'traveler' });

    const agent = request.agent(app);
    await loginAgent(agent, 'admin@example.com');

    const res = await agent.get('/api/v1/users');
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(3);
    expect(res.body.data.pagination.total).toBe(3);

    for (const item of res.body.data.items) {
      expect(item.passwordHash).toBeUndefined();
      expect(item.verificationTokenHash).toBeUndefined();
      expect(item.passwordResetTokenHash).toBeUndefined();
    }
  });

  it('paginates with page and limit', async () => {
    await createUser({ email: 'admin@example.com', role: 'admin' });
    await createUser({ email: 'traveler1@example.com', role: 'traveler' });
    await createUser({ email: 'traveler2@example.com', role: 'traveler' });

    const agent = request.agent(app);
    await loginAgent(agent, 'admin@example.com');

    const res = await agent.get('/api/v1/users').query({ page: 1, limit: 2 });
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
  });

  it('rejects an invalid limit with 400', async () => {
    await createUser({ email: 'admin@example.com', role: 'admin' });
    const agent = request.agent(app);
    await loginAgent(agent, 'admin@example.com');

    const res = await agent.get('/api/v1/users').query({ limit: 1000 });
    expect(res.status).toBe(400);
  });
});
