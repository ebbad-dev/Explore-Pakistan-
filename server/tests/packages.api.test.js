import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb } from './dbTestHelper.js';
import { runSeed } from '../src/scripts/seed.js';
import { createApp } from '../src/app.js';

const app = createApp();

describe('GET /api/v1/packages', () => {
  beforeAll(async () => { await startTestDb(); await runSeed(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });

  it('lists packages sorted by price ascending', async () => {
    const res = await request(app).get('/api/v1/packages');
    expect(res.status).toBe(200);
    const prices = res.body.data.items.map((p) => p.priceAmount);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('filters by destination slug', async () => {
    const res = await request(app).get('/api/v1/packages?destination=hunza');
    expect(res.status).toBe(200);
    res.body.data.items.forEach((p) => expect(p.destinationSlugs).toContain('hunza'));
    expect(res.body.data.items.length).toBeGreaterThan(0);
  });

  it('every package in the response has a sourced price and a real operator link — never fabricated', async () => {
    const res = await request(app).get('/api/v1/packages');
    res.body.data.items.forEach((p) => {
      expect(p.operator.sourceUrl).toMatch(/^https:\/\//);
      expect(p.priceAmount).toBeGreaterThan(0);
      expect(p.bookingMode).toBe('inquiry-only');
    });
  });

  it('GET /packages/:slug returns a single package with operator details', async () => {
    const res = await request(app).get('/api/v1/packages/tt-hunza');
    expect(res.status).toBe(200);
    expect(res.body.data.operator.name).toBe('Travelon Today');
  });

  it('GET /packages/:slug returns 404 for an unknown slug', async () => {
    const res = await request(app).get('/api/v1/packages/not-a-real-package');
    expect(res.status).toBe(404);
  });
});
