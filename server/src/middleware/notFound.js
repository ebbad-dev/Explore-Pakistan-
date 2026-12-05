import { fail } from '../utils/apiResponse.js';

export function notFound(req, res) {
  fail(res, `No route for ${req.method} ${req.originalUrl}`, 404);
}
