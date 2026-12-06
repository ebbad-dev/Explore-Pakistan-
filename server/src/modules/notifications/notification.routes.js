import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { listNotifications, markNotificationRead, markAllNotificationsRead } from './notification.controller.js';
import { listNotificationsQuerySchema, notificationIdParamSchema } from './notification.validation.js';

export const notificationRouter = Router();

notificationRouter.use(authenticate);

notificationRouter.get('/', validate(listNotificationsQuerySchema, 'query'), listNotifications);
notificationRouter.patch('/:id/read', doubleCsrfProtection, validate(notificationIdParamSchema, 'params'), markNotificationRead);
notificationRouter.post('/read-all', doubleCsrfProtection, markAllNotificationsRead);
