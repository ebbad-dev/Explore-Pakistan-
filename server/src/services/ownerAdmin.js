import argon2 from 'argon2';
import { User } from '../modules/users/user.model.js';

// Creates the site owner's real admin account from OWNER_ADMIN_EMAIL / OWNER_ADMIN_PASSWORD on start-up.
// It only ever creates or promotes: an existing password is never overwritten, so the owner can change it later.
export async function ensureOwnerAdmin({ env = process.env, log = console } = {}) {
  const email = String(env.OWNER_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(env.OWNER_ADMIN_PASSWORD || '');
  if (!email) return { status: 'skipped' };
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role === 'admin' && existing.emailVerified) return { status: 'exists' };
    existing.role = 'admin';
    existing.emailVerified = true;
    await existing.save();
    log.info?.(`[owner] promoted ${email} to admin`);
    return { status: 'promoted' };
  }
  // Same rule as sign-up: at least 8 characters, with a letter and a number.
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    log.warn?.('[owner] OWNER_ADMIN_PASSWORD needs 8+ characters with a letter and a number; no account created');
    return { status: 'weak-password' };
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await User.create({ name: String(env.OWNER_ADMIN_NAME || 'Site Owner'), email, passwordHash, emailVerified: true, role: 'admin' });
  log.info?.(`[owner] created admin ${email}`);
  return { status: 'created' };
}
