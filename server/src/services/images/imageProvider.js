// Image provider abstraction. Nothing outside this folder (and the admin
// image controller) should import the Cloudinary SDK directly — callers
// depend only on uploadImage()/deleteImage(), same pattern as
// src/services/email's provider abstraction.
//
// Contract:
//   uploadImage(buffer, { folder }) -> Promise<{ url, provider, providerPublicId, width, height, format }>
//   deleteImage(providerPublicId) -> Promise<void>
// Both throw ImageUploadError on failure. Never resolves "success" for an
// upload that didn't actually happen — see unconfiguredProvider.js.

export class ImageUploadError extends Error {
  constructor(message, status = 502, cause) {
    super(message);
    this.name = 'ImageUploadError';
    this.status = status;
    this.cause = cause;
  }
}
