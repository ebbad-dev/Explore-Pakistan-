import crypto from 'node:crypto';

// For verification/password-reset tokens: the random value is emailed to the user and never stored
export function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
