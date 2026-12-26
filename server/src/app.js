import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { demoGuard } from './middleware/demoGuard.js';
import { env } from './config/env.js';
import { requestId } from './middleware/requestId.js';
import { clientAddress } from './middleware/clientAddress.js';
import { notFound } from './middleware/notFound.js';
import { ApiError, errorHandler } from './middleware/errorHandler.js';
import { createSessionMiddleware } from './middleware/session.js';
import { healthRouter } from './modules/health/health.routes.js';
import { destinationRouter } from './modules/destinations/destination.routes.js';
import { packageRouter } from './modules/packages/package.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { userRouter } from './modules/users/user.routes.js';
import { tripRouter } from './modules/trips/trip.routes.js';
import { favoriteRouter } from './modules/favorites/favorite.routes.js';
import { storyRouter } from './modules/stories/story.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { bookingRequestRouter } from './modules/booking-requests/bookingRequest.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';
import { reviewRouter } from './modules/reviews/review.routes.js';
import { conciergeRouter } from './modules/concierge/concierge.routes.js';
import { supplierRouter } from './modules/suppliers/supplier.routes.js';
import { supplierEnquiryRouter } from './modules/supplier-enquiries/supplierEnquiry.routes.js';
import { membershipRouter } from './modules/memberships/membership.routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render/behind a reverse proxy — needed for correct secure-cookie and rate-limit IP detection

  app.use(requestId);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin/non-browser requests and anything on the explicit allowlist.
        if (!origin || env.frontendOrigins.includes(origin)) return callback(null, true);
        return callback(new ApiError(403, 'This website is not allowed to use the API.'));
      },
      credentials: true,
    }),
  );
  app.use(express.json({
    limit: '1mb',
    // Preserved verbatim on every request so a payment provider's webhook signature can be verified
    verify: (req, _res, buf) => { req.rawBody = buf; },
  }));
  app.use(cookieParser()); // required by csrf-csrf to read req.cookies for the double-submit check
  app.use(createSessionMiddleware());

  // General API rate limit.
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      // Raised from 300: a class or office behind one shared address browsing at once could reach 300 within minutes
      limit: 3000,
      keyGenerator: clientAddress,
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => env.nodeEnv === 'test',
    }),
  );

  app.use(demoGuard); // the public demo accounts are read-only where it matters
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/destinations', destinationRouter);
  app.use('/api/v1/packages', packageRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/users', userRouter);
  app.use('/api/v1/trips', tripRouter);
  app.use('/api/v1/favorites', favoriteRouter);
  app.use('/api/v1/stories', storyRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1/booking-requests', bookingRequestRouter);
  app.use('/api/v1/notifications', notificationRouter);
  app.use('/api/v1/reviews', reviewRouter);
  app.use('/api/v1/concierge', conciergeRouter);
  app.use('/api/v1/suppliers', supplierRouter);
  app.use('/api/v1/supplier-enquiries', supplierEnquiryRouter);
  app.use('/api/v1/memberships', membershipRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
