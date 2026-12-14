import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { doubleCsrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { getMyMembership, checkout, getMyPayment, verifyMyPayment, handleWebhook } from './membership.controller.js';
import { checkoutSchema, paymentIdParamSchema } from './membership.validation.js';

export const membershipRouter = Router();

// A provider's webhook is a server-to-server call with no browser session
// and no CSRF token to present — it authenticates itself through the
// adapter's own signature check (see payfastProvider.js/safepayProvider.js),
// never through this app's session/CSRF middleware, so this route is
// registered before `.use(authenticate)` below and is the only
// unauthenticated route in this router.
membershipRouter.post('/webhook/:provider', handleWebhook);

membershipRouter.use(authenticate);

membershipRouter.get('/me', getMyMembership);
membershipRouter.post('/checkout', doubleCsrfProtection, validate(checkoutSchema, 'body'), checkout);
membershipRouter.get('/payments/:id', validate(paymentIdParamSchema, 'params'), getMyPayment);
membershipRouter.post('/payments/:id/verify', doubleCsrfProtection, validate(paymentIdParamSchema, 'params'), verifyMyPayment);
