import mongoose from 'mongoose';
import { createApp } from './app.js';
import { env } from './config/env.js';

async function connectDb() {
  if (!env.mongoUri) {
    console.warn('[server] MONGODB_URI not set — starting without a database. /health/ready and all data routes will report unavailable.');
    return;
  }
  try {
    await mongoose.connect(env.mongoUri);
    console.log('[server] MongoDB connected');
  } catch (err) {
    console.error('[server] MongoDB connection failed:', err.message);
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
