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

  it('filters by minDays/maxDays duration range', async () => {
    const res = await request(app).get('/api/v1/packages?minDays=5&maxDays=7');
    expect(res.status).toBe(200);
    res.body.data.items.forEach((p) => {
      expect(p.duration.maxDays).toBeGreaterThanOrEqual(5);
      expect(p.duration.minDays).toBeLessThanOrEqual(7);
    });
    expect(res.body.data.items.length).toBeGreaterThan(0);
  });

  it('text-searches titles via q', async () => {
    const res = await request(app).get('/api/v1/packages?q=hunza');
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    res.body.data.items.forEach((p) => expect(p.title.toLowerCase()).toContain('hunza'));
  });

  it('an unmatched destination filter returns an empty list, not an error', async () => {
    const res = await request(app).get('/api/v1/packages?destination=not-a-real-destination');
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([]);
    expect(res.body.data.pagination.total).toBe(0);
  });

  it('rejects a non-numeric minDays with 400', async () => {
    const res = await request(app).get('/api/v1/packages?minDays=not-a-number');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('rejects a limit above the allowed maximum with 400', async () => {
    const res = await request(app).get('/api/v1/packages?limit=500');
    expect(res.status).toBe(400);
  });

  it('paginates with page/limit', async () => {
    const res = await request(app).get('/api/v1/packages?limit=2&page=1');
    expect(res.body.data.items.length).toBeLessThanOrEqual(2);
    expect(res.body.data.pagination.limit).toBe(2);
  });

  it('every package response carries the success/message/data envelope', async () => {
    const res = await request(app).get('/api/v1/packages');
    expect(res.body).toHaveProperty('success', true);
    expect(res.body).toHaveProperty('message');
    expect(res.body).toHaveProperty('data');
  });

  it('every package error response carries the success/message/errors envelope', async () => {
    const res = await request(app).get('/api/v1/packages/no-such-slug-at-all');
    expect(res.body).toHaveProperty('success', false);
    expect(res.body).toHaveProperty('message');
    expect(res.body).toHaveProperty('errors');
  });
});
