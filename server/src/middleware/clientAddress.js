import { isIP } from 'node:net';

// Render sits behind Cloudflare, so the nearest address is one of Cloudflare's own, shared by many visitors. Cloudflare
// writes this header itself and overwrites a forged one, so it is only trusted there.
export function clientAddress(req) {
  const visitor = process.env.RENDER ? String(req.headers['cf-connecting-ip'] || '').trim() : '';
  return isIP(visitor) ? visitor : req.ip;
}

// Counts attempts per account as well as per address, so one person guessing can't lock everyone else out.
export function accountAddress(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 200) : '';
  return `${clientAddress(req)}|${email}`;
}
