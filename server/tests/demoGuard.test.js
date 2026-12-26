import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { ensureOwnerAdmin } from '../src/services/ownerAdmin.js';

const app = createApp();
const quiet = { info: () => {}, warn: () => {} };

async function signIn(agent, { email, role }) {
  const passwordHash = await argon2.hash('password123', { type: argon2.argon2id });
  await User.create({ name: 'Someone', email, passwordHash, emailVerified: true, role });
  const csrf = (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
  await agent.post('/api/v1/auth/login').set('x-csrf-token', csrf).send({ email, password: 'password123' });
  return (await agent.get('/api/v1/auth/csrf-token')).body.data.csrfToken;
}

const destination = { slug: 'guard-place', name: 'Guard Place', region: 'punjab', coordinates: { lat: 31.5, lng: 74.3 }, categories: ['city'], estimatedDuration: { minDays: 1, maxDays: 2 } };

describe('Demo account guardrail', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); await Destination.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('lets the demo admin read the admin area but refuses changes with a clear safeguard message', async () => {
    const agent = request.agent(app);
    const csrf = await signIn(agent, { email: 'admin@explorepakistan.example', role: 'admin' });
    expect((await agent.get('/api/v1/admin/destinations')).status).toBe(200);
    const res = await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(destination);
    expect(res.status).toBe(403);
    expect(res.body.errors[0].code).toBe('demo_read_only');
    expect(res.body.message).toMatch(/safeguard/i);
    expect(await Destination.countDocuments()).toBe(0);
  });

  it('still lets the demo admin sign out', async () => {
    const agent = request.agent(app);
    const csrf = await signIn(agent, { email: 'admin@explorepakistan.example', role: 'admin' });
    expect((await agent.post('/api/v1/auth/logout').set('x-csrf-token', csrf)).status).toBe(200);
  });

  it('lets a real admin make the same change', async () => {
    const agent = request.agent(app);
    const csrf = await signIn(agent, { email: 'owner@example.com', role: 'admin' });
    const res = await agent.post('/api/v1/admin/destinations').set('x-csrf-token', csrf).send(destination);
    expect(res.status).toBe(201);
  });

  it('stops the demo traveller changing its password, so the next visitor can still sign in', async () => {
    const agent = request.agent(app);
    const csrf = await signIn(agent, { email: 'demo@explorepakistan.example', role: 'traveler' });
    const res = await agent.patch('/api/v1/auth/change-password').set('x-csrf-token', csrf).send({ currentPassword: 'password123', newPassword: 'another-password-1' });
    expect(res.status).toBe(403);
    expect(res.body.errors[0].code).toBe('demo_read_only');
  });
});

describe('ensureOwnerAdmin', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('creates a verified admin once and never overwrites its password', async () => {
    const env = { OWNER_ADMIN_EMAIL: 'Owner@Example.com', OWNER_ADMIN_PASSWORD: 'a-long-owner-password' };
    expect((await ensureOwnerAdmin({ env, log: quiet })).status).toBe('created');
    const user = await User.findOne({ email: 'owner@example.com' }).select('+passwordHash');
    expect(user.role).toBe('admin');
    expect(user.emailVerified).toBe(true);
    const hash = user.passwordHash;
    expect((await ensureOwnerAdmin({ env: { ...env, OWNER_ADMIN_PASSWORD: 'a-different-password' }, log: quiet })).status).toBe('exists');
    expect((await User.findOne({ email: 'owner@example.com' }).select('+passwordHash')).passwordHash).toBe(hash);
  });

  it('does nothing without an email, and refuses a short password', async () => {
    expect((await ensureOwnerAdmin({ env: {}, log: quiet })).status).toBe('skipped');
    expect((await ensureOwnerAdmin({ env: { OWNER_ADMIN_EMAIL: 'o@example.com', OWNER_ADMIN_PASSWORD: 'short' }, log: quiet })).status).toBe('weak-password');
    expect(await User.countDocuments()).toBe(0);
  });
});
