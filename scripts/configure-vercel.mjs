import { writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function makeVercelConfig(origin) {
  const parsed = new URL(origin);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password ||
      parsed.pathname !== '/' || parsed.search || parsed.hash ||
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]' || !parsed.hostname.endsWith('.onrender.com')) {
    throw new Error('Use the actual HTTPS onrender.com service origin, without path or credentials.');
  }
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: 'vite',
    buildCommand: 'npm run build',
    outputDirectory: 'dist',
    rewrites: [
      { source: '/api/:path*', destination: parsed.origin + '/api/:path*' },
      { source: '/:path*', destination: '/index.html' },
    ],
    headers: [
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      { source: '/(.*)', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ] },
    ],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = makeVercelConfig(process.argv[2]);
  const target = resolve('vercel.json');
  if (existsSync(target)) throw new Error('vercel.json already exists; review it before replacing.');
  writeFileSync(target, JSON.stringify(config, null, 2) + '\n', { flag: 'wx' });
  console.log('Wrote vercel.json; review and verify proxy cookies before launch.');
}