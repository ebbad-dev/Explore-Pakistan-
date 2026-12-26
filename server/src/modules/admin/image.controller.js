import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { getImageProvider } from '../../services/images/index.js';
import { ImageUploadError } from '../../services/images/imageProvider.js';
import { Destination } from '../destinations/destination.model.js';
import { Story } from '../stories/story.model.js';
import { escapeRegex } from '../../utils/escapeRegex.js';
import { ApiError, asyncHandler } from '../../middleware/errorHandler.js';
import { ok } from '../../utils/apiResponse.js';
import { recordAuditLog } from './auditLog.service.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB — strict upload size limit per the brief.
// Only the formats this site actually uses — not an exhaustive "every image format" allowlist.
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const multerUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES } }).single('image');

// Wraps multer so its errors become the same ApiError shape every other admin endpoint uses, instead of an uncaught 500.
export function uploadMiddleware(req, res, next) {
  multerUpload(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new ApiError(400, `Image must be smaller than ${Math.round(MAX_FILE_BYTES / (1024 * 1024))}MB.`));
    }
    return next(new ApiError(400, 'Could not process the uploaded file.'));
  });
}

export const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No image file was provided.');

  // Never trust the declared extension or Content-Type alone
  const detected = await fileTypeFromBuffer(req.file.buffer);
  if (!detected || !ALLOWED_MIME_TYPES.has(detected.mime)) {
    throw new ApiError(400, 'Only JPEG, PNG or WebP images are accepted.');
  }

  let result;
  try {
    result = await getImageProvider().uploadImage(req.file.buffer, { folder: 'explore-pakistan' });
  } catch (err) {
    if (err instanceof ImageUploadError) throw new ApiError(err.status, err.message);
    throw err;
  }

  await recordAuditLog(req, {
    action: 'image.upload',
    resourceType: 'Image',
    summary: `Uploaded an image (${result.providerPublicId}).`,
    metadata: { providerPublicId: result.providerPublicId, width: result.width, height: result.height },
  });

  ok(res, result, 'Image uploaded.', 201);
});

// Query-string publicId rather than a path param: Cloudinary public ids routinely contain "/"
export const deleteImage = asyncHandler(async (req, res) => {
  const { publicId } = req.query;
  if (!publicId) throw new ApiError(400, 'publicId is required.');
  // Content-addressed catalogue assets are shared by destinations, stories, and the approved public media manifest.
  if (publicId.startsWith('explore-pakistan/catalogue/')) {
    throw new ApiError(409, 'This shared catalogue image cannot be deleted through the admin upload manager.');
  }

  // Prevent accidental deletion of an image referenced by a destination
  const refCount = await Destination.countDocuments({ 'images.providerPublicId': publicId });
  if (refCount > 0) {
    throw new ApiError(409, 'This image is still attached to a destination — remove it there first.', [{ refCount }]);
  }
  const storyCount = await Story.countDocuments({ 'coverImage.url': { $regex: escapeRegex(publicId) } });
  if (storyCount > 0) {
    throw new ApiError(409, 'This image is still the cover of a story — change it there first.', [{ refCount: storyCount }]);
  }

  try {
    await getImageProvider().deleteImage(publicId);
  } catch (err) {
    if (err instanceof ImageUploadError) throw new ApiError(err.status, err.message);
    throw err;
  }

  await recordAuditLog(req, { action: 'image.delete', resourceType: 'Image', summary: `Deleted an image (${publicId}).` });
  ok(res, {}, 'Image deleted.');
});
