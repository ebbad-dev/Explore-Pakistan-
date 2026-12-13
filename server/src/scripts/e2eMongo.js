// Phase 11C — a tiny, long-running helper that gives the root project's
// Playwright E2E harness (e2e/admin/) a fully isolated, ephemeral MongoDB
// instance to point a real backend server at. Never touches the local dev
// Docker Mongo, a developer's own data, or anything resembling production —
// this database exists only in a temp directory for the lifetime of this
// process and is thrown away when it exits.
//
// Run: node src/scripts/e2eMongo.js
// Prints exactly one line "MONGO_READY <uri>" to stdout once the in-memory
// mongod is accepting connections, then stays alive until killed (SIGTERM/
// SIGINT), at which point it stops mongod and exits.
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
