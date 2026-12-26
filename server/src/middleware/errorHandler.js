import { fail } from '../utils/apiResponse.js';

// Thrown deliberately by controllers/services for expected failure cases with a safe-to-show message.
export class ApiError extends Error {
  constructor(status, message, errors = []) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

// Wrap an async route handler so a rejected promise reaches errorHandler instead of crashing the process or hanging the
export function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

// Must be registered last.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  const message = err.status ? err.message : 'Internal server error';
  const errors = err.errors || [];

  if (!err.status) {
    // Unexpected error — log with request id for correlation, never leak the stack or raw message to the client in production.
    console.error(`[${req.id}]`, err);
  }

  fail(res, message, status, errors);
}
