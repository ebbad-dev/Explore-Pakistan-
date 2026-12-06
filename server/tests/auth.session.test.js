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

async function createVerifiedUser({ email = 'traveler@example.com', password = 'password123', role = 'traveler' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name: 'Traveler', email, passwordHash, emailVerified: true, role });
}

async function loginAgent(agent, email = 'traveler@example.com', password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

describe('GET /api/v1/auth/me', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('returns 401 for an anonymous request', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('returns the authenticated user after login (restores auth state on refresh)', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);

    const res = await agent.get('/api/v1/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('traveler@example.com');
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });

  it('returns 401 after the user has been deleted mid-session', async () => {
    const user = await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    await User.deleteOne({ _id: user._id });

    const res = await agent.get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('returns 403 once the account is suspended mid-session, not 401', async () => {
    const user = await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    await User.updateOne({ _id: user._id }, { accountStatus: 'suspended' });

    const res = await agent.get('/api/v1/auth/me');
    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/auth/logout', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('destroys the session so a subsequent protected request fails', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);

    const csrfToken = await getCsrf(agent);
    const logoutRes = await agent.post('/api/v1/auth/logout').set('x-csrf-token', csrfToken);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.get('/api/v1/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('is safe to call twice (idempotent)', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);

    const csrfToken = await getCsrf(agent);
    const first = await agent.post('/api/v1/auth/logout').set('x-csrf-token', csrfToken);
    expect(first.status).toBe(200);

    const csrfToken2 = await getCsrf(agent);
    const second = await agent.post('/api/v1/auth/logout').set('x-csrf-token', csrfToken2);
    expect(second.status).toBe(200);
  });

  it('requires a CSRF token', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const res = await agent.post('/api/v1/auth/logout');
    expect(res.status).toBe(403);
  });
});

describe('authorize() middleware', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('a traveler cannot pass an admin-only check', async () => {
    const { authorize } = await import('../src/middleware/auth.js');
    const middleware = authorize('admin');
    const req = { user: { role: 'traveler' } };
    let calledWithError = null;
    middleware(req, {}, (err) => { calledWithError = err; });
    expect(calledWithError).toBeTruthy();
    expect(calledWithError.status).toBe(403);
  });

  it('an admin passes an admin-only check', async () => {
    const { authorize } = await import('../src/middleware/auth.js');
    const middleware = authorize('admin');
    const req = { user: { role: 'admin' } };
    let calledWithError = 'not-called';
    middleware(req, {}, (err) => { calledWithError = err; });
    expect(calledWithError).toBeUndefined();
  });
});
