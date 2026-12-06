import { ImageUploadError } from './imageProvider.js';

// Selected whenever CLOUDINARY_* env vars are absent. Lets every other
// admin feature keep working (destinations/packages/stories can still be
// created and edited with manually-entered image URLs, e.g. the existing
// local WebP set) while making upload itself fail loudly and honestly —
// never faking a successful upload, per the brief's explicit requirement.
export function createUnconfiguredProvider() {
  return {
    name: 'unconfigured',
    async uploadImage() {
      throw new ImageUploadError('Image uploads are not available: Cloudinary is not configured on this server.', 503);
    },
    async deleteImage() {
      throw new ImageUploadError('Image uploads are not available: Cloudinary is not configured on this server.', 503);
    },
  };
}
