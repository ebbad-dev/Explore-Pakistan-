import { describe, it, expect } from 'vitest';
import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';

// The real auth routes skip rate limiting under NODE_ENV=test (see
// auth.routes.js's skipInTests) so the rest of the functional auth suite
// isn't throttled by sharing one Express app/limiter store across many test
// cases. This file builds the same limiter configuration in isolation, with
// that skip removed, to prove the throttling itself actually works.
describe('rate limiting', () => {
  it('blocks a request once the configured limit is exceeded within the window', async () => {
    const app = express();
    app.use(rateLimit({
      windowMs: 60 * 1000,
      limit: 3,
      standardHeaders: true,
      legacyHeaders: false,
      message: { success: false, message: 'Too many attempts. Try again later.', errors: [] },
    }));
    app.post('/test', (req, res) => res.json({ success: true }));

    for (let i = 0; i < 3; i += 1) {
      const res = await request(app).post('/test');
      expect(res.status).toBe(200);
    }
    const blocked = await request(app).post('/test');
    expect(blocked.status).toBe(429);
    expect(blocked.body.success).toBe(false);
  });
});
