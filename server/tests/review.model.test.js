import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Review } from '../src/modules/reviews/review.model.js';
import { Destination } from '../src/modules/destinations/destination.model.js';

async function makeDestination(overrides = {}) {
  return Destination.create({
    slug: 'skardu', name: 'Skardu', region: 'gilgit-baltistan',
    coordinates: { lat: 35.3, lng: 75.6 },
    categories: ['lakes'], estimatedDuration: { minDays: 2, maxDays: 3 },
    ...overrides,
  });
}

function validFields(overrides = {}) {
  return {
    userId: new mongoose.Types.ObjectId(),
    rating: 4,
    ...overrides,
  };
}

describe('Review model', () => {
  let destination;

  beforeAll(async () => { await startTestDb(); await Review.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); destination = await makeDestination(); });

  describe('schema validation', () => {
    it('requires userId', async () => {
      await expect(Review.create({ destinationId: destination._id, rating: 4 })).rejects.toThrow();
    });

    it('requires destinationId', async () => {
      await expect(Review.create(validFields())).rejects.toThrow();
    });

    it('requires rating', async () => {
      await expect(Review.create({ userId: new mongoose.Types.ObjectId(), destinationId: destination._id })).rejects.toThrow();
    });

    it('accepts rating 1 and rating 5', async () => {
      await expect(Review.create(validFields({ destinationId: destination._id, rating: 1 }))).resolves.toBeTruthy();
      await expect(Review.create(validFields({ destinationId: destination._id, userId: new mongoose.Types.ObjectId(), rating: 5 }))).resolves.toBeTruthy();
    });

    it('rejects rating 0 and rating 6', async () => {
      await expect(Review.create(validFields({ destinationId: destination._id, rating: 0 }))).rejects.toThrow();
      await expect(Review.create(validFields({ destinationId: destination._id, rating: 6 }))).rejects.toThrow();
    });

    it('rejects a fractional rating', async () => {
      await expect(Review.create(validFields({ destinationId: destination._id, rating: 3.5 }))).rejects.toThrow();
    });

    it('allows a review with no title or body — a rating alone is a complete review', async () => {
      const review = await Review.create(validFields({ destinationId: destination._id }));
      expect(review.title).toBe('');
      expect(review.body).toBe('');
    });

    it('trims title and body and enforces their maximum lengths', async () => {
      const review = await Review.create(validFields({ destinationId: destination._id, title: '  Great trip  ', body: '  Loved it  ' }));
      expect(review.title).toBe('Great trip');
      expect(review.body).toBe('Loved it');

      await expect(Review.create(validFields({
        destinationId: destination._id, userId: new mongoose.Types.ObjectId(), title: 'x'.repeat(121),
      }))).rejects.toThrow();
      await expect(Review.create(validFields({
        destinationId: destination._id, userId: new mongoose.Types.ObjectId(), body: 'x'.repeat(2001),
      }))).rejects.toThrow();
    });

    it('defaults status to pending', async () => {
      const review = await Review.create(validFields({ destinationId: destination._id }));
      expect(review.status).toBe('pending');
    });

    it('only accepts the three permitted statuses', async () => {
      await expect(Review.create(validFields({ destinationId: destination._id, status: 'approved' }))).rejects.toThrow();
      await expect(Review.create(validFields({ destinationId: destination._id, status: 'published' }))).resolves.toBeTruthy();
    });

    it('creates createdAt/updatedAt timestamps', async () => {
      const review = await Review.create(validFields({ destinationId: destination._id }));
      expect(review.createdAt).toBeInstanceOf(Date);
      expect(review.updatedAt).toBeInstanceOf(Date);
    });
  });

  describe('unique constraint (real database index, not an application check)', () => {
    it('prevents the same user from reviewing the same destination twice', async () => {
      const userId = new mongoose.Types.ObjectId();
      await Review.create(validFields({ userId, destinationId: destination._id }));
      await expect(Review.create(validFields({ userId, destinationId: destination._id }))).rejects.toMatchObject({ code: 11000 });
    });

    it('allows two different users to review the same destination', async () => {
      await Review.create(validFields({ destinationId: destination._id }));
      await expect(Review.create(validFields({ destinationId: destination._id }))).resolves.toBeTruthy();
    });

    it('allows the same user to review two different destinations', async () => {
      const userId = new mongoose.Types.ObjectId();
      const other = await makeDestination({ slug: 'hunza', name: 'Hunza' });
      await Review.create(validFields({ userId, destinationId: destination._id }));
      await expect(Review.create(validFields({ userId, destinationId: other._id }))).resolves.toBeTruthy();
    });
  });

  describe('moderation metadata', () => {
    it('allows a pending review to exist without moderation metadata', async () => {
      const review = await Review.create(validFields({ destinationId: destination._id, status: 'pending' }));
      expect(review.moderation).toBeNull();
    });

    it('allows a published review to store valid moderator metadata', async () => {
      const adminId = new mongoose.Types.ObjectId();
      const review = await Review.create(validFields({
        destinationId: destination._id, status: 'published',
        moderation: { moderatedByAdminId: adminId, moderatedAt: new Date(), reason: 'Looks genuine.' },
      }));
      expect(review.moderation.moderatedByAdminId.toString()).toBe(adminId.toString());
    });

    it('rejects a rejected review with no moderation metadata at all', async () => {
      await expect(Review.create(validFields({ destinationId: destination._id, status: 'rejected' }))).rejects.toThrow();
    });

    it('rejects a rejected review whose moderation metadata is incomplete', async () => {
      await expect(Review.create(validFields({
        destinationId: destination._id, status: 'rejected',
        moderation: { moderatedAt: new Date() }, // missing moderatedByAdminId
      }))).rejects.toThrow();
    });

    it('accepts a valid rejected review with complete moderation metadata', async () => {
      const adminId = new mongoose.Types.ObjectId();
      const review = await Review.create(validFields({
        destinationId: destination._id, status: 'rejected',
        moderation: { moderatedByAdminId: adminId, moderatedAt: new Date(), reason: 'Does not describe this destination.' },
      }));
      expect(review.status).toBe('rejected');
      expect(review.moderation.reason).toBe('Does not describe this destination.');
    });
  });
});
