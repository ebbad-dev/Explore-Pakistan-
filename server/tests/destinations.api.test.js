import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { runSeed } from '../src/scripts/seed.js';
import { createApp } from '../src/app.js';

const app = createApp();

describe('GET /api/v1/destinations', () => {
  beforeAll(async () => { await startTestDb(); await runSeed(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });

  it('lists destinations with pagination metadata', async () => {
    const res = await request(app).get('/api/v1/destinations');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    expect(res.body.data.pagination).toHaveProperty('total');
  });

  it('filters by region', async () => {
    const res = await request(app).get('/api/v1/destinations?region=sindh');
    expect(res.status).toBe(200);
    res.body.data.items.forEach((d) => expect(d.region).toBe('sindh'));
    expect(res.body.data.items.length).toBeGreaterThan(0);
  });

  it('filters by category', async () => {
    const res = await request(app).get('/api/v1/destinations?category=mountains');
    expect(res.status).toBe(200);
    res.body.data.items.forEach((d) => expect(d.categories).toContain('mountains'));
  });

  it('rejects an invalid region value with 400', async () => {
    const res = await request(app).get('/api/v1/destinations?region=not-a-real-region');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('paginates with page/limit', async () => {
    const res = await request(app).get('/api/v1/destinations?limit=2&page=1');
    expect(res.body.data.items.length).toBeLessThanOrEqual(2);
    expect(res.body.data.pagination.limit).toBe(2);
  });

  it('GET /destinations/:slug returns a single destination', async () => {
    const res = await request(app).get('/api/v1/destinations/hunza');
    expect(res.status).toBe(200);
    expect(res.body.data.slug).toBe('hunza');
    expect(res.body.data.name).toBe('Hunza Valley');
  });

  it('GET /destinations/:slug returns 404 for an unknown slug', async () => {
    const res = await request(app).get('/api/v1/destinations/not-a-real-place');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('GET /destinations/featured never 500s even with zero featured destinations', async () => {
    const res = await request(app).get('/api/v1/destinations/featured');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });
});
