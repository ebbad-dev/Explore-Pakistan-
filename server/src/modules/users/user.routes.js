import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { updateMeSchema, listUsersQuerySchema } from './user.validation.js';
import { getMe, updateMe, listUsers } from './user.controller.js';

export const userRouter = Router();

userRouter.get('/me', authenticate, getMe);
userRouter.patch('/me', authenticate, doubleCsrfProtection, validate(updateMeSchema, 'body'), updateMe);

// Admin-only. Real route (not just a unit test) exercising authorize().
userRouter.get('/', authenticate, authorize('admin'), validate(listUsersQuerySchema, 'query'), listUsers);
