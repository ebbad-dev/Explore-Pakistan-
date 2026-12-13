// Phase 11C — seeds exactly the two accounts the admin-workflow E2E suite
// needs (one admin, one ordinary traveler) into the isolated, ephemeral
// MongoDB that e2eMongo.js started. Never run this against MONGODB_URI
// pointed at a real dev or production database — it is only ever invoked
// by the Playwright harness (e2e/admin/) against its own throwaway mongod.
//
// Run: MONGODB_URI=<uri> node src/scripts/e2eSeedUsers.js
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
