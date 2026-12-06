import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { User } from '../src/modules/users/user.model.js';
import { isValidEmail, isValidPassword, createAdminUser } from '../src/scripts/createAdmin.js';

describe('createAdmin validation helpers', () => {
  it('accepts a well-formed email', () => {
    expect(isValidEmail('admin@example.com')).toBe(true);
  });

  it('rejects a malformed email', () => {
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('missing@tld')).toBe(false);
  });

  it('accepts a password with 8+ chars, a letter and a digit', () => {
    expect(isValidPassword('password123')).toBe(true);
  });

  it('rejects a too-short, digit-only, or letter-only password', () => {
    expect(isValidPassword('ab1')).toBe(false);
    expect(isValidPassword('12345678')).toBe(false);
    expect(isValidPassword('abcdefgh')).toBe(false);
  });
});

describe('createAdminUser', () => {
  beforeAll(async () => { await startTestDb(); await User.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('creates a verified admin with an Argon2id password hash', async () => {
    const admin = await createAdminUser({ name: 'Ops', email: 'Ops@Example.com', password: 'password123' });

    expect(admin.email).toBe('ops@example.com'); // normalized
    expect(admin.role).toBe('admin');
    expect(admin.emailVerified).toBe(true);

    const stored = await User.findById(admin._id).select('+passwordHash');
    expect(stored.passwordHash).not.toBe('password123');
    expect(stored.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('never exposes passwordHash on the returned document', async () => {
    const admin = await createAdminUser({ name: 'Ops', email: 'ops2@example.com', password: 'password123' });
    expect(admin.toJSON().passwordHash).toBeUndefined();
  });

  it('rejects a duplicate email', async () => {
    await createAdminUser({ name: 'Ops', email: 'dupe@example.com', password: 'password123' });
    await expect(createAdminUser({ name: 'Ops Two', email: 'dupe@example.com', password: 'password456' }))
      .rejects.toThrow(/already exists/);
  });
});
