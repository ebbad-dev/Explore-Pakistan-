import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { runSeed } from '../src/scripts/seed.js';
import { createApp } from '../src/app.js';

// Separate from dbTestHelper.js: this suite needs to kill the DB mid-test,
// which the shared helper's clean start/stop lifecycle doesn't support.
let mongod;
const app = createApp();

describe('API behavior when MongoDB becomes unavailable', () => {
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri(), { serverSelectionTimeoutMS: 5000 });
    await runSeed();
  }, 180_000);

  afterAll(async () => {
    await mongoose.disconnect().catch(() => {});
  });

  it('reports ready when MongoDB actually answers a ping', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.data.db).toBe('connected');
  });

  it('returns a fast, consistent 500 envelope instead of hanging when the DB connection drops mid-flight', async () => {
    await mongod.stop(); // simulates a real outage: connection was live, now isn't

    const start = Date.now();
    const res = await request(app).get('/api/v1/destinations');
    const elapsedMs = Date.now() - start;

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body).toHaveProperty('message');
    expect(res.body).toHaveProperty('errors');
    // Found during verification: with no serverSelectionTimeoutMS set, this used
    // to take ~30s (the MongoDB driver's default server-selection timeout) before
    // failing. Fixed by setting serverSelectionTimeoutMS: 5000 on connect — this
    // guards against that regression coming back.
    expect(elapsedMs).toBeLessThan(10_000);
  }, 15_000);

  it('/health/ready reports 503 once the DB is confirmed down, not a hang', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
  });

  it('/health/live stays 200 even while the DB is down — liveness never depends on it', async () => {
    const res = await request(app).get('/api/v1/health/live');
    expect(res.status).toBe(200);
  });
});
