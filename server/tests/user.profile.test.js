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

async function createVerifiedUser({ email = 'traveler@example.com', password = 'password123' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name: 'Traveler', email, passwordHash, emailVerified: true });
}

async function loginAgent(agent, email = 'traveler@example.com', password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

describe('GET /api/v1/users/me', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('requires authentication', async () => {
    const res = await request(app).get('/api/v1/users/me');
    expect(res.status).toBe(401);
  });

  it('returns the authenticated user', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const res = await agent.get('/api/v1/users/me');
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('traveler@example.com');
  });
});

describe('PATCH /api/v1/users/me', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('updates name and profile fields', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);

    const res = await agent.patch('/api/v1/users/me').set('x-csrf-token', csrfToken).send({
      name: 'Ayesha Khan',
      profile: { phone: '+92-300-0000000', homeCity: 'lahore', interests: ['mountains', 'food'], pace: 'relaxed' },
    });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Ayesha Khan');
    expect(res.body.data.profile.homeCity).toBe('lahore');
    expect(res.body.data.profile.interests).toEqual(['mountains', 'food']);
  });

  it('allows a partial update without clobbering other profile fields', async () => {
    const user = await createVerifiedUser();
    user.profile = { phone: '111', homeCity: 'karachi', interests: ['culture'], pace: 'moderate' };
    await user.save();

    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);
    const res = await agent.patch('/api/v1/users/me').set('x-csrf-token', csrfToken).send({ profile: { pace: 'fast' } });

    expect(res.status).toBe(200);
    expect(res.body.data.profile.pace).toBe('fast');
    expect(res.body.data.profile.homeCity).toBe('karachi'); // untouched
    expect(res.body.data.profile.interests).toEqual(['culture']); // untouched
  });

  it('rejects an attempt to set role via the request body with 400', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);
    const res = await agent.patch('/api/v1/users/me').set('x-csrf-token', csrfToken).send({ name: 'Still Traveler', role: 'admin' });
    expect(res.status).toBe(400);

    const user = await User.findOne({ email: 'traveler@example.com' });
    expect(user.role).toBe('traveler');
  });

  it('rejects an attempt to change email via this endpoint with 400', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);
    const res = await agent.patch('/api/v1/users/me').set('x-csrf-token', csrfToken).send({ email: 'new@example.com' });
    expect(res.status).toBe(400);

    const user = await User.findOne({ email: 'traveler@example.com' });
    expect(user).toBeTruthy();
  });

  it('rejects an attempt to set accountStatus or passwordHash directly with 400', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);
    const res = await agent.patch('/api/v1/users/me').set('x-csrf-token', csrfToken).send({ accountStatus: 'suspended', passwordHash: 'hacked' });
    expect(res.status).toBe(400);
  });

  it('requires authentication', async () => {
    const res = await request(app).patch('/api/v1/users/me').send({ name: 'Nope' });
    expect(res.status).toBe(401);
  });

  it('requires a CSRF token', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const res = await agent.patch('/api/v1/users/me').send({ name: 'No Csrf' });
    expect(res.status).toBe(403);
  });
});
