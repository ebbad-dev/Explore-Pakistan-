import { ImageUploadError } from './imageProvider.js';

// Selected whenever CLOUDINARY_* env vars are absent.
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
