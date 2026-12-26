// Seeds the two public demo logins the sign-in drawer offers
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { DEMO_ACCOUNTS, ensureDemoAccounts } from '../services/demoAccounts.js';

export const DEMO_EMAIL = DEMO_ACCOUNTS[0].email;
export const DEMO_PASSWORD = DEMO_ACCOUNTS[0].password;

async function main() {
  if (!env.mongoUri) throw new Error('MONGODB_URI is required.');
  await mongoose.connect(env.mongoUri);
  await ensureDemoAccounts();
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('[seedDemoUser] failed:', err.message);
  process.exit(1);
});
