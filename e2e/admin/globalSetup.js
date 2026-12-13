// Phase 11C — brings up a fully isolated stack for the admin-workflow E2E
// suite: an ephemeral in-memory MongoDB, a real backend server instance
// pointed at it, and a real Vite dev server pointed at that backend. None
// of this touches a developer's local Docker Mongo, their own dev data,
// or anything resembling production — everything here is created fresh
// and torn down by globalTeardown.js at the end of the run.
import { registry, PORTS } from './processRegistry.js';
import { SERVER_DIR, ROOT_DIR, waitForHttp, spawnAndWaitForStdout, runToCompletion } from './harnessUtils.js';

const SESSION_SECRET = 'e2e-only-session-secret-never-used-anywhere-real';

export default async function globalSetup() {
  console.log('[e2e] starting ephemeral MongoDB...');
  const { proc: mongoProc, match } = await spawnAndWaitForStdout(
    'node', ['src/scripts/e2eMongo.js'],
    // First run on a machine without a cached mongod binary downloads it
    // (~100-900MB depending on platform) — generous timeout to cover that
    // one-time cost; subsequent runs reuse the cache and are fast.
    { cwd: SERVER_DIR, readyPattern: /MONGO_READY (\S+)/, timeoutMs: 300_000, label: 'e2e-mongo' },
  );
  registry.mongoProcess = mongoProc;
  const mongoUri = match[1];
  console.log('[e2e] ephemeral MongoDB ready.');

  console.log('[e2e] seeding E2E admin/traveler accounts...');
  await runToCompletion(
    'node', ['src/scripts/e2eSeedUsers.js'],
    { cwd: SERVER_DIR, env: { MONGODB_URI: mongoUri }, label: 'e2e-seed-users', timeoutMs: 30_000 },
  );
  console.log('[e2e] seed accounts ready.');

  // The frontend's own top-level data load (destinations/packages, used by
  // the public homepage regardless of which route is requested) fails hard
  // with no data at all — an empty DB isn't a realistic "degraded" case the
  // app is designed to tolerate, it's just missing the seed step every
  // local dev setup normally runs. This reuses the project's own real
  // destination/package catalogue (server/src/scripts/seed.js) — never
  // fabricated data — exactly as README's local-dev setup instructs.
  console.log('[e2e] seeding real destination/package catalogue...');
  await runToCompletion(
    'node', ['src/scripts/seed.js'],
    { cwd: SERVER_DIR, env: { MONGODB_URI: mongoUri }, label: 'e2e-seed-catalogue', timeoutMs: 60_000 },
  );
  console.log('[e2e] catalogue seeded.');

  console.log('[e2e] starting backend server...');
  const { spawn } = await import('node:child_process');
  const backendProc = spawn('node', ['src/server.js'], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      MONGODB_URI: mongoUri,
      SESSION_SECRET,
      PORT: String(PORTS.backend),
      FRONTEND_ORIGINS: `http://localhost:${PORTS.frontend}`,
      NODE_ENV: 'test', // never 'production' here — cookie.secure must stay false for plain http://localhost
    },
    // No shell here: `node` is a real, directly-executable binary on every
    // platform. Running it through a shell wrapper would make its pid
    // untrackable for a clean teardown (see processRegistry.js's killProcess).
  });
  backendProc.stdout.on('data', (chunk) => process.stdout.write(`[backend] ${chunk}`));
  backendProc.stderr.on('data', (chunk) => process.stderr.write(`[backend] ${chunk}`));
  registry.backendProcess = backendProc;
  await waitForHttp(`http://localhost:${PORTS.backend}/api/v1/health/live`, { timeoutMs: 30_000 });
  console.log('[e2e] backend ready.');

  console.log('[e2e] starting frontend dev server...');
  const frontendProc = spawn('npx', ['vite', '--port', String(PORTS.frontend), '--strictPort'], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      VITE_API_BASE_URL: `http://localhost:${PORTS.backend}/api/v1`,
    },
    shell: process.platform === 'win32',
  });
  frontendProc.stdout.on('data', (chunk) => process.stdout.write(`[frontend] ${chunk}`));
  frontendProc.stderr.on('data', (chunk) => process.stderr.write(`[frontend] ${chunk}`));
  registry.frontendProcess = frontendProc;
  await waitForHttp(`http://localhost:${PORTS.frontend}/`, { timeoutMs: 30_000 });
  console.log('[e2e] frontend ready.');
}
