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

async function createVerifiedUser({ email = 'traveler@example.com', password = 'password123', accountStatus = 'active' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name: 'Traveler', email, passwordHash, emailVerified: true, accountStatus });
}

describe('POST /api/v1/auth/login', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('logs in with correct credentials and returns a safe user object', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);

    const res = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('traveler@example.com');
    expect(res.body.data).not.toHaveProperty('passwordHash');
    expect(res.headers['set-cookie'].some((c) => c.startsWith('ep.sid='))).toBe(true);
  });

  it('rejects an incorrect password with a generic 401', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password.');
  });

  it('rejects a nonexistent email with the exact same generic message as a wrong password', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email: 'nobody@example.com', password: 'password123' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password.');
  });

  it('rejects a suspended account with 403, only after the password is verified', async () => {
    await createVerifiedUser({ email: 'suspended@example.com', accountStatus: 'suspended' });
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);

    const wrongPass = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email: 'suspended@example.com', password: 'wrong' });
    expect(wrongPass.status).toBe(401); // wrong password still looks generic, even though the account is suspended

    const csrfToken2 = await getCsrf(agent);
    const rightPass = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken2).send({ email: 'suspended@example.com', password: 'password123' });
    expect(rightPass.status).toBe(403);
    expect(rightPass.body.message).toMatch(/suspended/i);
  });

  it('rejects an unverified account with 403 and a distinguishable error code', async () => {
    const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
    await User.create({ name: 'Unverified', email: 'unverified@example.com', passwordHash, emailVerified: false });
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email: 'unverified@example.com', password: 'password123' });
    expect(res.status).toBe(403);
    expect(res.body.errors).toEqual([{ code: 'email_not_verified' }]);
  });

  it('rejects a request with no CSRF token', async () => {
    await createVerifiedUser();
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'traveler@example.com', password: 'password123' });
    expect(res.status).toBe(403);
  });

  it('regenerates the session id on every successful login (session-fixation defense)', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/v1/auth/csrf-token');
    const sidBeforeCookie = csrfRes.headers['set-cookie'].find((c) => c.startsWith('ep.sid='));
    const sidBefore = sidBeforeCookie.split(';')[0].split('=')[1];

    const res = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfRes.body.data.csrfToken).send({ email: 'traveler@example.com', password: 'password123' });
    const sidAfterCookie = res.headers['set-cookie'].find((c) => c.startsWith('ep.sid='));
    const sidAfter = sidAfterCookie.split(';')[0].split('=')[1];

    expect(sidAfter).toBeTruthy();
    expect(sidAfter).not.toBe(sidBefore);
  });

  it('rejects invalid request bodies with 400 before ever querying the database', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email: 'not-an-email', password: '' });
    expect(res.status).toBe(400);
  });
});
