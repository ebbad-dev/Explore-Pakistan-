// Seeds exactly the two accounts the admin-workflow E2E suite needs into the isolated
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { User } from '../modules/users/user.model.js';

export const E2E_ADMIN_EMAIL = 'e2e-admin@example.invalid';
export const E2E_TRAVELER_EMAIL = 'e2e-traveler@example.invalid';
export const E2E_PASSWORD = 'E2eTestPassw0rd!';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required.');
  await mongoose.connect(uri);

  const passwordHash = await argon2.hash(E2E_PASSWORD, { type: argon2.argon2id });
  await User.create({
    name: 'E2E Admin', email: E2E_ADMIN_EMAIL, passwordHash, emailVerified: true, role: 'admin',
  });
  await User.create({
    name: 'E2E Traveler', email: E2E_TRAVELER_EMAIL, passwordHash, emailVerified: true, role: 'traveler',
  });

  await mongoose.disconnect();
  console.log('SEED_READY');
}

main().catch((err) => {
  console.error('[e2eSeedUsers] failed:', err);
  process.exit(1);
});
