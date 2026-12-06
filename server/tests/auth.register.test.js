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

describe('POST /api/v1/auth/register', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetEmailProviderForTests(); });

  it('registers a valid new account and sends a verification email', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);

    const res = await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
      name: 'Ayesha Khan', email: 'ayesha@example.com', password: 'password123', confirmPassword: 'password123',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).not.toHaveProperty('passwordHash');

    const user = await User.findOne({ email: 'ayesha@example.com' });
    expect(user).toBeTruthy();
    expect(user.role).toBe('traveler');
    expect(user.emailVerified).toBe(false);

    const sent = getEmailProvider()._sent;
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ayesha@example.com');
    expect(sent[0].subject).toMatch(/verify/i);
  });

  it('rejects a request with no CSRF token', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'No Csrf', email: 'nocsrf@example.com', password: 'password123', confirmPassword: 'password123',
    });
    expect(res.status).toBe(403);
    const user = await User.findOne({ email: 'nocsrf@example.com' });
    expect(user).toBeNull();
  });

  it('rejects duplicate email registration with 409, without creating a second record', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
      name: 'First', email: 'dup@example.com', password: 'password123', confirmPassword: 'password123',
    });

    const agent2 = request.agent(app);
    const csrfToken2 = await getCsrf(agent2);
    const res = await agent2.post('/api/v1/auth/register').set('x-csrf-token', csrfToken2).send({
      name: 'Second', email: 'dup@example.com', password: 'otherPass123', confirmPassword: 'otherPass123',
    });
    expect(res.status).toBe(409);
    const count = await User.countDocuments({ email: 'dup@example.com' });
    expect(count).toBe(1);
  });

  it('rejects an invalid email with 400', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
      name: 'Bad Email', email: 'not-an-email', password: 'password123', confirmPassword: 'password123',
    });
    expect(res.status).toBe(400);
  });

  it('rejects a weak password with 400', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
      name: 'Weak Password', email: 'weak@example.com', password: 'short', confirmPassword: 'short',
    });
    expect(res.status).toBe(400);
  });

  it('rejects mismatched password confirmation with 400', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    const res = await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
      name: 'Mismatch', email: 'mismatch@example.com', password: 'password123', confirmPassword: 'password124',
    });
    expect(res.status).toBe(400);
  });

  it('ignores any role or accountStatus the client tries to send', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
      name: 'Role Injection', email: 'roleinjection@example.com', password: 'password123', confirmPassword: 'password123',
      role: 'admin', accountStatus: 'active',
    });
    const user = await User.findOne({ email: 'roleinjection@example.com' });
    expect(user.role).toBe('traveler');
  });

  it('stores an Argon2id password hash, never the plaintext password', async () => {
    const agent = request.agent(app);
    const csrfToken = await getCsrf(agent);
    await agent.post('/api/v1/auth/register').set('x-csrf-token', csrfToken).send({
      name: 'Hash Check', email: 'hashcheck@example.com', password: 'password123', confirmPassword: 'password123',
    });
    const user = await User.findOne({ email: 'hashcheck@example.com' }).select('+passwordHash');
    expect(user.passwordHash).not.toBe('password123');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
  });
});
