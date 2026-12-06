import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { getEmailProvider, _resetEmailProviderForTests } from '../src/services/email/index.js';

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

function extractTokenFromSentEmail() {
  const sent = getEmailProvider()._sent;
  const last = sent[sent.length - 1];
  const match = last.text.match(/token=([a-f0-9]+)/);
  return match[1];
}

async function registerUser(agent, email = 'traveler@example.com') {
  const csrfToken = await getCsrf(agent);
  await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
    name: 'Traveler', email, password: 'password123', confirmPassword: 'password123',
  });
}

describe('POST /api/v1/auth/verify-email', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetEmailProviderForTests(); });

  it('verifies a valid token and marks the account emailVerified', async () => {
    const agent = request.agent(app);
    await registerUser(agent);
    const token = extractTokenFromSentEmail();

    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken).send({ token });
    expect(res.status).toBe(200);

    const user = await User.findOne({ email: 'traveler@example.com' });
    expect(user.emailVerified).toBe(true);
  });

  it('clears the token hash and expiry after a successful verification', async () => {
    const agent = request.agent(app);
    await registerUser(agent);
    const token = extractTokenFromSentEmail();
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken).send({ token });

    const user = await User.findOne({ email: 'traveler@example.com' }).select('+verificationTokenHash +verificationTokenExpiresAt');
    expect(user.verificationTokenHash).toBeNull();
    expect(user.verificationTokenExpiresAt).toBeNull();
  });

  it('rejects an invalid token with 400', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken).send({ token: 'not-a-real-token' });
    expect(res.status).toBe(400);
  });

  it('rejects an expired token with 400', async () => {
    const agent = request.agent(app);
    await registerUser(agent);
    const token = extractTokenFromSentEmail();
    await User.updateOne({ email: 'traveler@example.com' }, { verificationTokenExpiresAt: new Date(Date.now() - 1000) });

    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken).send({ token });
    expect(res.status).toBe(400);
  });

  it('rejects a reused (already-consumed) token with 400', async () => {
    const agent = request.agent(app);
    await registerUser(agent);
    const token = extractTokenFromSentEmail();

    const csrfToken = await getCsrf(agent);
    const first = await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken).send({ token });
    expect(first.status).toBe(200);

    const csrfToken2 = await getCsrf(agent);
    const second = await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken2).send({ token });
    expect(second.status).toBe(400);
  });
});

describe('POST /api/v1/auth/resend-verification', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetEmailProviderForTests(); });

  it('sends a new verification email for an unverified account', async () => {
    const agent = request.agent(app);
    await registerUser(agent);
    _resetEmailProviderForTests();

    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/resend-verification').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    expect(res.status).toBe(200);
    expect(getEmailProvider()._sent).toHaveLength(1);
  });

  it('issues a new token that invalidates the old one', async () => {
    const agent = request.agent(app);
    await registerUser(agent);
    const oldToken = extractTokenFromSentEmail();

    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/resend-verification').set('x-csrf-token', csrfToken).send({ email: 'traveler@example.com' });
    const newToken = extractTokenFromSentEmail();
    expect(newToken).not.toBe(oldToken);

    const csrfToken2 = await getCsrf(agent);
    const oldTokenRes = await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken2).send({ token: oldToken });
    expect(oldTokenRes.status).toBe(400);

    const csrfToken3 = await getCsrf(agent);
    const newTokenRes = await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken3).send({ token: newToken });
    expect(newTokenRes.status).toBe(200);
  });

  it('returns the same generic response for a nonexistent email, without sending anything', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/resend-verification').set('x-csrf-token', csrfToken).send({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
    expect(getEmailProvider()._sent).toHaveLength(0);
  });

  it('returns the same generic response for an already-verified account, without sending anything', async () => {
    const agent = request.agent(app);
    await registerUser(agent);
    const token = extractTokenFromSentEmail();
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/verify-email').set('x-csrf-token', csrfToken).send({ token });
    _resetEmailProviderForTests();

    const csrfToken2 = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/resend-verification').set('x-csrf-token', csrfToken2).send({ email: 'traveler@example.com' });
    expect(res.status).toBe(200);
    expect(getEmailProvider()._sent).toHaveLength(0);
  });
});
