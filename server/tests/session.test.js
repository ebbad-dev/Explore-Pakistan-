import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Full cookie-issuance / Mongo-persistence behavior is exercised end-to-end
// once a real route writes to req.session (login, Milestone C) — this file
// covers createSessionMiddleware()'s own setup logic in isolation.

describe('createSessionMiddleware', () => {
  let mongod;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
  }, 180_000);

  afterAll(async () => {
    await mongod.stop();
  });

  it('builds a Mongo-backed store without throwing when MONGODB_URI is set', async () => {
    vi.resetModules();
    process.env.MONGODB_URI = mongod.getUri();
    delete process.env.NODE_ENV_OVERRIDE;
    const { createSessionMiddleware } = await import('../src/middleware/session.js');
    expect(() => createSessionMiddleware()).not.toThrow();
    delete process.env.MONGODB_URI;
  });

  it('falls back to the default MemoryStore outside production when MONGODB_URI is missing', async () => {
    vi.resetModules();
    delete process.env.MONGODB_URI;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { createSessionMiddleware } = await import('../src/middleware/session.js');
    expect(() => createSessionMiddleware()).not.toThrow();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('in-memory session store'));
    warnSpy.mockRestore();
  });

  it('refuses to start without MONGODB_URI in production rather than silently using MemoryStore', async () => {
    vi.resetModules();
    delete process.env.MONGODB_URI;
    process.env.NODE_ENV = 'production';
    const { createSessionMiddleware } = await import('../src/middleware/session.js');
    expect(() => createSessionMiddleware()).toThrow(/MONGODB_URI is required/);
    process.env.NODE_ENV = 'test';
  });
});
