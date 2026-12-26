import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import argon2 from 'argon2';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { User } from '../src/modules/users/user.model.js';
import { DEMO_ACCOUNTS, demoAccountsEnabled, ensureDemoAccounts } from '../src/services/demoAccounts.js';

const quiet = { log: () => {} };

describe('demoAccountsEnabled', () => {
  it('is on for local development and staging servers, off for tests and other production servers', () => {
    expect(demoAccountsEnabled({ nodeEnv: 'development' }, undefined)).toBe(true);
    expect(demoAccountsEnabled({ nodeEnv: 'production', appPublicUrl: 'https://explore-pakistan-staging.vercel.app' }, undefined)).toBe(true);
    expect(demoAccountsEnabled({ nodeEnv: 'production', appPublicUrl: 'https://explorepakistan.pk' }, undefined)).toBe(false);
    expect(demoAccountsEnabled({ nodeEnv: 'test' }, undefined)).toBe(false);
  });

  it('obeys DEMO_ACCOUNTS when it is set, with off always winning', () => {
    expect(demoAccountsEnabled({ nodeEnv: 'production', appPublicUrl: 'https://explorepakistan.pk' }, 'on')).toBe(true);
    expect(demoAccountsEnabled({ nodeEnv: 'production', appPublicUrl: 'https://explore-pakistan-staging.vercel.app' }, 'off')).toBe(false);
    expect(demoAccountsEnabled({ nodeEnv: 'development' }, 'false')).toBe(false);
  });
});

describe('ensureDemoAccounts', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('creates a verified traveller and a verified administrator with the listed passwords', async () => {
    await ensureDemoAccounts(quiet);
    for (const account of DEMO_ACCOUNTS) {
      const user = await User.findOne({ email: account.email }).select('+passwordHash');
      expect(user.role).toBe(account.role);
      expect(user.emailVerified).toBe(true);
      expect(await argon2.verify(user.passwordHash, account.password)).toBe(true);
    }
    expect(await User.countDocuments()).toBe(DEMO_ACCOUNTS.length);
  });

  it('is idempotent, and puts back a changed password or a suspension', async () => {
    await ensureDemoAccounts(quiet);
    const admin = DEMO_ACCOUNTS.find((a) => a.role === 'admin');
    await User.updateOne({ email: admin.email }, { passwordHash: await argon2.hash('SomethingElse99'), accountStatus: 'suspended' });
    const results = await ensureDemoAccounts(quiet);
    expect(results).toContain(`restored ${admin.email}`);
    const user = await User.findOne({ email: admin.email }).select('+passwordHash');
    expect(user.accountStatus).toBe('active');
    expect(await argon2.verify(user.passwordHash, admin.password)).toBe(true);
    expect(await User.countDocuments()).toBe(DEMO_ACCOUNTS.length);
  });

  it('never touches an existing account with a different role at a demo address', async () => {
    const traveller = DEMO_ACCOUNTS.find((a) => a.role === 'traveler');
    await User.create({ name: 'Someone', email: traveller.email, passwordHash: await argon2.hash('TheirOwn123'), emailVerified: true, role: 'admin' });
    const results = await ensureDemoAccounts(quiet);
    expect(results).toContain(`skipped ${traveller.email} (role admin)`);
    const user = await User.findOne({ email: traveller.email }).select('+passwordHash');
    expect(await argon2.verify(user.passwordHash, 'TheirOwn123')).toBe(true);
  });
});
