import { randomUUID } from 'node:crypto';

export function requestId(req, res, next) {
  const given = String(req.headers['x-request-id'] || '');
  req.id = /^[\w-]{8,64}$/.test(given) ? given : randomUUID(); // it is written to the logs, so only a plain id is kept
  res.setHeader('X-Request-Id', req.id);
  next();
}
