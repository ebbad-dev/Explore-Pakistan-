import { ApiError } from './errorHandler.js';

// Validates req[part] (default "query") against a Zod schema and replaces it
// with the parsed/coerced value, so controllers always see clean input.
export function validate(schema, part = 'query') {
  return (req, res, next) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      const errors = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      return next(new ApiError(400, 'Invalid request', errors));
    }
    req[part] = result.data;
    next();
  };
}
