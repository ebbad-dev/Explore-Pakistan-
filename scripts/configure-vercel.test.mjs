import test from 'node:test';
import assert from 'node:assert/strict';
import { makeVercelConfig } from './configure-vercel.mjs';

test('API proxy takes priority over SPA routing and does not cache responses', () => {
  const conf = makeVercelConfig('https://example-staging.onrender.com');
  assert.equal(conf.rewrites[0].destination, 'https://example-staging.onrender.com/api/:path*');
  assert.equal(conf.rewrites[1].destination, '/index.html');
  assert.deepEqual(conf.headers[0].headers, [{key:'Cache-Control',value:'no-store'}]);
});
test('does not generate a proxy to localhost, an arbitrary origin or a credential-bearing URL', () => {
  for (const url of ['http://example.onrender.com','https://localhost','https://example.com','https://user:password@example.onrender.com','https://example.onrender.com/api','https://example.onrender.com/?x=1']) {
    assert.throws(() => makeVercelConfig(url));
  }
});