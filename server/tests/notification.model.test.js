import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Notification } from '../src/modules/notifications/notification.model.js';

function validFields(overrides = {}) {
  return {
    userId: new mongoose.Types.ObjectId(),
    type: 'booking.received',
    title: 'Inquiry received',
    message: 'We have received your inquiry.',
    resourceType: 'BookingRequest',
    resourceId: new mongoose.Types.ObjectId(),
    ...overrides,
  };
}

describe('Notification model', () => {
  beforeAll(async () => { await startTestDb(); await Notification.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('creates a notification with sensible defaults', async () => {
    const n = await Notification.create(validFields());
    expect(n.readAt).toBeNull();
    expect(n.createdAt).toBeTruthy();
    expect(n.updatedAt).toBeUndefined();
  });

  it('requires userId, type, title, message and resourceType', async () => {
    await expect(Notification.create({})).rejects.toThrow();
  });

  it('rejects an invalid type', async () => {
    await expect(Notification.create(validFields({ type: 'not-a-real-type' }))).rejects.toThrow();
  });

  it('allows resourceId to be absent', async () => {
    const n = await Notification.create(validFields({ resourceId: undefined }));
    expect(n.resourceId).toBeNull();
  });
});
