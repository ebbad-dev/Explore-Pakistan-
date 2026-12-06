import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { updateMeSchema } from './user.validation.js';
import { getMe, updateMe } from './user.controller.js';

export const userRouter = Router();

userRouter.get('/me', authenticate, getMe);
userRouter.patch('/me', authenticate, doubleCsrfProtection, validate(updateMeSchema, 'body'), updateMe);
