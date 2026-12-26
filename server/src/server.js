import mongoose from 'mongoose';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { demoAccountsEnabled, ensureDemoAccounts } from './services/demoAccounts.js';
import { ensureOwnerAdmin } from './services/ownerAdmin.js';
import { ensureDirectory } from './services/directorySeed.js';

async function connectDb() {
  if (!env.mongoUri) {
    console.warn('[server] MONGODB_URI not set — starting without a database. /health/ready and all data routes will report unavailable.');
    return;
  }
  try {
    // Without this, a dropped connection makes every in-flight query hang for the driver's 30s default server-selection
    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log('[server] MongoDB connected');
  } catch (err) {
    console.error('[server] MongoDB connection failed:', err.message);
    return;
  }
  // The public demo logins, on a demo deployment only.
  if (demoAccountsEnabled(env)) {
    await ensureDemoAccounts().catch((err) => console.error('[demo] could not prepare the demo accounts:', err.message));
  }
  // The owner's real admin account, when OWNER_ADMIN_EMAIL is set.
  await ensureOwnerAdmin().catch((err) => console.error('[owner] could not prepare the owner admin:', err.message));
  // The verified starting listings for Find stays and the partner directory; DIRECTORY_SEED=off skips them.
  if (String(process.env.DIRECTORY_SEED || '').toLowerCase() !== 'off') {
    await ensureDirectory().catch((err) => console.error('[directory] could not add the starting listings:', err.message));
  }
}

async function main() {
  await connectDb();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[server] listening on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] received ${signal}, shutting down`);
    server.close(async () => {
      await mongoose.connection.close();
      process.exit(0);
    });
    // Force-exit if close hangs
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main();
