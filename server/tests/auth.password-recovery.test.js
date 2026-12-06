import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { getEmailProvider, _resetEmailProviderForTests } from '../src/services/email/index.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

function extractResetToken() {
  const sent = getEmailProvider()._sent;
  const last = sent[sent.length - 1];
  return last.text.match(/token=([a-f0-9]+)/)[1];
}

async function createVerifiedUser({ email = 'traveler@example.com', password = 'password123' } = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name: 'Traveler', email, passwordHash, emailVerified: true });
}

async function loginAgent(agent, email = 'traveler@example.com', password = 'password123') {
  const csrfToken = await getCsrf(agent);
  return agent.post('/api/v1/auth/login').set('x-csrf-token', csrfToken).send({ email, password });
}

describe('POST /api/v1/auth/forgot-password', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetEmailProviderForTests(); });

  it('sends a reset email for an existing account', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/forgot-password').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    expect(res.status).toBe(200);
    expect(getEmailProvider()._sent).toHaveLength(1);
  });

  it('returns the identical generic response for a nonexistent email, sending nothing', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/forgot-password').set('x-csrf-token', csrfToken).send({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
    expect(getEmailProvider()._sent).toHaveLength(0);
  });
});

describe('POST /api/v1/auth/reset-password', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetEmailProviderForTests(); });

  it('resets the password with a valid token, and the new password then works for login', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/forgot-password').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    const token = extractResetToken();

    const csrfToken2 = await getCsrf(agent);
    const resetRes = await agent.post('/api/v1/auth/reset-password').set('x-csrf-token', csrfToken2).send({ token, password: 'newPassword456', confirmPassword: 'newPassword456' });
    expect(resetRes.status).toBe(200);

    const loginRes = await loginAgent(agent, 'traveler@example.com', 'newPassword456');
    expect(loginRes.status).toBe(200);
  });

  it('rejects the old password after a reset', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/forgot-password').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    const token = extractResetToken();
    const csrfToken2 = await getCsrf(agent);
    await agent.post('/api/v1/auth/reset-password').set('x-csrf-token', csrfToken2).send({ token, password: 'newPassword456', confirmPassword: 'newPassword456' });

    const loginRes = await loginAgent(agent, 'traveler@example.com', 'password123');
    expect(loginRes.status).toBe(401);
  });

  it('rejects an expired token with 400', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/forgot-password').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    const token = extractResetToken();
    await User.updateOne({ email: 'traveler@example.com' }, { passwordResetTokenExpiresAt: new Date(Date.now() - 1000) });

    const csrfToken2 = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/reset-password').set('x-csrf-token', csrfToken2).send({ token, password: 'newPassword456', confirmPassword: 'newPassword456' });
    expect(res.status).toBe(400);
  });

  it('rejects token reuse (a second reset-password call with the same token)', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/forgot-password').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    const token = extractResetToken();

    const csrfToken2 = await getCsrf(agent);
    const first = await agent.post('/api/v1/auth/reset-password').set('x-csrf-token', csrfToken2).send({ token, password: 'newPassword456', confirmPassword: 'newPassword456' });
    expect(first.status).toBe(200);

    const csrfToken3 = await getCsrf(agent);
    const second = await agent.post('/api/v1/auth/reset-password').set('x-csrf-token', csrfToken3).send({ token, password: 'anotherPassword789', confirmPassword: 'anotherPassword789' });
    expect(second.status).toBe(400);
  });

  it('invalidates an existing logged-in session elsewhere once the password is reset', async () => {
    await createVerifiedUser();
    const existingAgent = request.agent(app);
    await loginAgent(existingAgent);
    expect((await existingAgent.get('/api/v1/auth/me')).status).toBe(200);

    const resetAgent = request.agent(app);
    const csrfToken = await getCsrf(resetAgent);
    await resetAgent.post('/api/v1/auth/forgot-password').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    const token = extractResetToken();
    const csrfToken2 = await getCsrf(resetAgent);
    await resetAgent.post('/api/v1/auth/reset-password').set('x-csrf-token', csrfToken2).send({ token, password: 'newPassword456', confirmPassword: 'newPassword456' });

    const staleMe = await existingAgent.get('/api/v1/auth/me');
    expect(staleMe.status).toBe(401);
  });
});

describe('PATCH /api/v1/auth/change-password', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('changes the password when the current password is correct', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);
    const res = await agent.patch('/api/v1/auth/change-password').set('x-csrf-token', csrfToken).send({ currentPassword: 'password123', newPassword: 'newPassword456', confirmNewPassword: 'newPassword456' });
    expect(res.status).toBe(200);

    const loginRes = await loginAgent(request.agent(app), 'traveler@example.com', 'newPassword456');
    expect(loginRes.status).toBe(200);
  });

  it('rejects an incorrect current password with 401', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const csrfToken = await getCsrf(agent);
    const res = await agent.patch('/api/v1/auth/change-password').set('x-csrf-token', csrfToken).send({ currentPassword: 'wrong-password', newPassword: 'newPassword456', confirmNewPassword: 'newPassword456' });
    expect(res.status).toBe(401);
  });

  it('requires authentication', async () => {
    const res = await request(app).patch('/api/v1/auth/change-password').send({ currentPassword: 'x', newPassword: 'newPassword456', confirmNewPassword: 'newPassword456' });
    expect(res.status).toBe(401);
  });

  it('keeps the current session working after the change, while invalidating other sessions', async () => {
    await createVerifiedUser();
    const agent = request.agent(app);
    await loginAgent(agent);
    const otherAgent = request.agent(app);
    await loginAgent(otherAgent);

    const csrfToken = await getCsrf(agent);
    await agent.patch('/api/v1/auth/change-password').set('x-csrf-token', csrfToken).send({ currentPassword: 'password123', newPassword: 'newPassword456', confirmNewPassword: 'newPassword456' });

    const sameSessionMe = await agent.get('/api/v1/auth/me');
    expect(sameSessionMe.status).toBe(200);

    const otherSessionMe = await otherAgent.get('/api/v1/auth/me');
    expect(otherSessionMe.status).toBe(401);
  });
});
