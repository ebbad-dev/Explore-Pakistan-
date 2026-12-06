import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { User } from '../src/modules/users/user.model.js';

describe('User model', () => {
  beforeAll(async () => {
    await startTestDb();
    // Index creation (including the unique email index) happens
    // asynchronously after connecting — without this, the uniqueness test
    // below can race ahead of the index actually existing and wrongly pass.
    await User.init();
  }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('creates a user with defaults: traveler role, active status, unverified email', async () => {
    const user = await User.create({ name: 'Ayesha Khan', email: 'Ayesha@Example.com', passwordHash: 'x' });
    expect(user.role).toBe('traveler');
    expect(user.accountStatus).toBe('active');
    expect(user.emailVerified).toBe(false);
  });

  it('normalizes email to lowercase and trimmed on save', async () => {
    const user = await User.create({ name: 'Bilal', email: '  Bilal@EXAMPLE.com  ', passwordHash: 'x' });
    expect(user.email).toBe('bilal@example.com');
  });

  it('enforces a real unique index on email, not just schema validation', async () => {
    await User.create({ name: 'First', email: 'dup@example.com', passwordHash: 'x' });
    await expect(User.create({ name: 'Second', email: 'dup@example.com', passwordHash: 'y' })).rejects.toMatchObject({ code: 11000 });
  });

  it('requires name, email and passwordHash', async () => {
    await expect(User.create({ email: 'no-name@example.com', passwordHash: 'x' })).rejects.toThrow();
    await expect(User.create({ name: 'No Email', passwordHash: 'x' })).rejects.toThrow();
    await expect(User.create({ name: 'No Hash', email: 'no-hash@example.com' })).rejects.toThrow();
  });

  it('never serializes passwordHash or private token fields, even after selecting them explicitly', async () => {
    await User.create({
      name: 'Private Fields',
      email: 'private@example.com',
      passwordHash: 'super-secret-hash',
      verificationTokenHash: 'token-hash',
      verificationTokenExpiresAt: new Date(),
    });
    const fetched = await User.findOne({ email: 'private@example.com' }).select('+passwordHash +verificationTokenHash +verificationTokenExpiresAt');
    expect(fetched.passwordHash).toBe('super-secret-hash'); // present on the Mongoose doc itself
    const json = fetched.toJSON();
    expect(json.passwordHash).toBeUndefined();
    expect(json.verificationTokenHash).toBeUndefined();
    expect(json.verificationTokenExpiresAt).toBeUndefined();
    expect(json.__v).toBeUndefined();
  });

  it('omits passwordHash and token fields from a plain find() by default', async () => {
    await User.create({ name: 'Default Select', email: 'default@example.com', passwordHash: 'secret' });
    const fetched = await User.findOne({ email: 'default@example.com' });
    expect(fetched.passwordHash).toBeUndefined();
  });

  it('stores profile fields and defaults profile to an empty-shaped object', async () => {
    const user = await User.create({ name: 'Has Profile', email: 'profile@example.com', passwordHash: 'x', profile: { homeCity: 'lahore' } });
    expect(user.profile.homeCity).toBe('lahore');
    expect(user.profile.interests).toEqual([]);

    const noProfile = await User.create({ name: 'No Profile', email: 'noprofile@example.com', passwordHash: 'x' });
    expect(noProfile.profile.interests).toEqual([]);
  });
});
