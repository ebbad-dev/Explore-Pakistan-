// A tiny, long-running helper that gives the root project's Playwright E2E harness a fully isolated
import { MongoMemoryServer } from 'mongodb-memory-server';

async function main() {
  const mongod = await MongoMemoryServer.create({ instance: { dbName: 'explore_pakistan_e2e' } });
  console.log(`MONGO_READY ${mongod.getUri()}`);

  const shutdown = async () => {
    await mongod.stop();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('[e2eMongo] failed to start:', err);
  process.exit(1);
});
