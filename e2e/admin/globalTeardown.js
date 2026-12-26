import { registry, killProcess } from './processRegistry.js';

export default async function globalTeardown() {
  console.log('[e2e] tearing down frontend/backend/mongo...');
  await killProcess(registry.frontendProcess, 'frontend');
  await killProcess(registry.backendProcess, 'backend');
  // The mongo helper stops its own in-memory mongod on SIGTERM before exiting — killing it here is enough
  await killProcess(registry.mongoProcess, 'mongo');
  console.log('[e2e] teardown complete.');
}
