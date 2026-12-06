import crypto from 'node:crypto';

// For verification/password-reset tokens: the random value is emailed to the
// user and never stored; only its hash is stored, so a database read alone
// can never produce a usable token. SHA-256 (not Argon2) is correct here —
// the secret being hashed is already a high-entropy random value the
// attacker would have to already possess, not a human-chosen password.
export function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
