import { User } from '../users/user.model.js';
import { Destination } from '../destinations/destination.model.js';
import { Package } from '../packages/package.model.js';
import { Story } from '../stories/story.model.js';
import { AuditLog } from './auditLog.model.js';
import { ok } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../middleware/errorHandler.js';

// Every number here is a real aggregate/count query against the actual
// collections — nothing is hardcoded and nothing is derived from frontend
// localStorage, per the brief's explicit requirement. No booking-shaped
// statistic is included: there is no booking/reservation collection yet,
// and the brief explicitly forbids inventing one's numbers ahead of it.
export const getDashboard = asyncHandler(async (req, res) => {
  const [
    totalUsers, activeUsers, suspendedUsers,
    totalDestinations, publishedDestinations,
    totalPackages, publishedPackages,
    totalStories, publishedStories,
    recentActivity,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ accountStatus: 'active' }),
    User.countDocuments({ accountStatus: 'suspended' }),
    Destination.countDocuments({}),
    Destination.countDocuments({ isPublished: true }),
    Package.countDocuments({}),
    Package.countDocuments({ isPublished: true }),
    Story.countDocuments({}),
    Story.countDocuments({ isPublished: true }),
    AuditLog.find({}).sort({ createdAt: -1 }).limit(10).populate('actorUserId', 'name email').lean(),
  ]);

  ok(res, {
    users: { total: totalUsers, active: activeUsers, suspended: suspendedUsers },
    destinations: { total: totalDestinations, published: publishedDestinations, unpublished: totalDestinations - publishedDestinations },
    packages: { total: totalPackages, published: publishedPackages, unpublished: totalPackages - publishedPackages },
    stories: { total: totalStories, published: publishedStories, unpublished: totalStories - publishedStories },
    recentActivity: recentActivity.map((entry) => ({
      id: entry._id,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      summary: entry.summary,
      actor: entry.actorUserId ? { id: entry.actorUserId._id, name: entry.actorUserId.name, email: entry.actorUserId.email } : null,
      createdAt: entry.createdAt,
    })),
  });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, resourceType, action } = req.query;
  const filter = {};
  if (resourceType) filter.resourceType = resourceType;
  if (action) filter.action = action;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actorUserId', 'name email').lean(),
    AuditLog.countDocuments(filter),
  ]);

  ok(res, {
    items: items.map((entry) => ({
      id: entry._id,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      summary: entry.summary,
      metadata: entry.metadata,
      actor: entry.actorUserId ? { id: entry.actorUserId._id, name: entry.actorUserId.name, email: entry.actorUserId.email } : null,
      createdAt: entry.createdAt,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});
