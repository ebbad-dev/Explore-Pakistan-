import { ImageUploadError } from './imageProvider.js';

// Real Cloudinary-backed provider. Lazily imports the SDK so this file can
// exist (and be unit-tested in shape) even before the `cloudinary` package
// is configured — mirrors src/services/email/resendProvider.js.
export function createCloudinaryProvider({ cloudName, apiKey, apiSecret }) {
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('createCloudinaryProvider requires cloudName, apiKey and apiSecret');
  }

  let client;
  async function getClient() {
    if (!client) {
      const { v2 } = await import('cloudinary');
      v2.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
      client = v2;
    }
    return client;
  }

  return {
    name: 'cloudinary',
    async uploadImage(buffer, { folder = 'explore-pakistan' } = {}) {
      const cloudinary = await getClient();
      try {
        const result = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder,
              resource_type: 'image',
              // Sensible default transformation/delivery: cap dimensions and
              // let Cloudinary pick the best format/quality for the client —
              // never serve an oversized original.
              transformation: [{ width: 2000, height: 2000, crop: 'limit' }],
              fetch_format: 'auto',
              quality: 'auto',
            },
            (error, uploadResult) => (error ? reject(error) : resolve(uploadResult)),
          );
          stream.end(buffer);
        });
        return {
          url: result.secure_url,
          provider: 'cloudinary',
          providerPublicId: result.public_id,
          width: result.width,
          height: result.height,
          format: result.format,
        };
      } catch (err) {
        throw new ImageUploadError(`Cloudinary rejected the upload: ${err.message || err}`, 502, err);
      }
    },
    async deleteImage(providerPublicId) {
      const cloudinary = await getClient();
      try {
        await cloudinary.uploader.destroy(providerPublicId, { resource_type: 'image' });
      } catch (err) {
        throw new ImageUploadError(`Cloudinary rejected the deletion: ${err.message || err}`, 502, err);
      }
    },
  };
}
