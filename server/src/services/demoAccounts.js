// The two public demo logins the boarding drawer offers ("Fill in a demo account"), so reviewers can
// enter the site, and the administration area, without registering and verifying an email address.
//
// They are created on a demo deployment only: a local development server, a server whose public URL
// is a staging one, or any server started with DEMO_ACCOUNTS=on. DEMO_ACCOUNTS=off always wins, and a
// production server that is not staging never gets them unless it asks. The work is idempotent and
// additive: it uses the existing User model (no schema change), creates an account only when its email
// is free, and touches no other document. Because the passwords are published on the sign-in page, a
// visitor could change one or suspend an account; each start puts the two accounts back as listed.
import argon2 from 'argon2';
import { User } from '../modules/users/user.model.js';

// Keep in step with DEMO_ACCOUNTS in src/main.jsx (the sign-in drawer shows these openly).
export const DEMO_ACCOUNTS = [
  { email: 'demo@explorepakistan.example', password: 'DemoTraveller2026', name: 'Demo Traveller', role: 'traveler', profile: { homeCity: 'Lahore', interests: ['heritage', 'mountains'] } },
  { email: 'admin@explorepakistan.example', password: 'DemoAdmin2026', name: 'Demo Administrator', role: 'admin', profile: { homeCity: 'Islamabad', interests: [] } },
];

export function demoAccountsEnabled(env, raw = process.env.DEMO_ACCOUNTS) {
  const flag = String(raw ?? '').trim().toLowerCase();
  if (['off', '0', 'false', 'no'].includes(flag)) return false;
  if (['on', '1', 'true', 'yes'].includes(flag)) return true;
  if (env.nodeEnv === 'test') return false;
  if (env.nodeEnv === 'development') return true;
  return /staging/i.test(String(env.appPublicUrl || ''));
}

export async function ensureDemoAccounts({ log = console } = {}) {
  const results = [];
  for (const account of DEMO_ACCOUNTS) {
    const existing = await User.findOne({ email: account.email }).select('+passwordHash');
    if (!existing) {
      const passwordHash = await argon2.hash(account.password, { type: argon2.argon2id });
      await User.create({ name: account.name, email: account.email, passwordHash, emailVerified: true, role: account.role, profile: account.profile });
      results.push(`created ${account.email}`);
      continue;
    }
    // Only an account this module owns (the reserved .example address with its listed role) is repaired.
    if (existing.role !== account.role) { results.push(`skipped ${account.email} (role ${existing.role})`); continue; }
    let changed = false;
    const passwordOk = existing.passwordHash ? await argon2.verify(existing.passwordHash, account.password).catch(() => false) : false;
    if (!passwordOk) { existing.passwordHash = await argon2.hash(account.password, { type: argon2.argon2id }); changed = true; }
    if (!existing.emailVerified) { existing.emailVerified = true; changed = true; }
    if (existing.accountStatus && existing.accountStatus !== 'active') { existing.accountStatus = 'active'; changed = true; }
    if (changed) await existing.save();
    results.push(`${changed ? 'restored' : 'ok'} ${account.email}`);
  }
  log.log?.(`[demo] demo accounts: ${results.join(', ')}`);
  return results;
}
