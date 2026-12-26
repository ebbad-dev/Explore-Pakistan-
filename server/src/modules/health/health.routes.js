import { Router } from 'express';
import mongoose from 'mongoose';
import { ok, fail } from '../../utils/apiResponse.js';

export const healthRouter = Router();

// Liveness: the process is up and able to respond.
healthRouter.get('/live', (req, res) => {
  ok(res, { uptimeSeconds: Math.round(process.uptime()) }, 'Service is live');
});

// Readiness: the service can actually serve data requests right now.
healthRouter.get('/ready', async (req, res) => {
  const state = mongoose.connection.readyState; // 0 disconnected, 1 connected, 2 connecting, 3 disconnecting
  const dbConnected = state === 1;
  if (!dbConnected) {
    return fail(res, 'Database not connected', 503, [{ db: 'disconnected' }]);
  }
  // Driver connection state can lag a real outage until the next heartbeat.
  try {
    await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
    return ok(res, { db: 'connected' }, 'Service is ready');
  } catch {
    return fail(res, 'Database not connected', 503, [{ db: 'disconnected' }]);
  }
});
