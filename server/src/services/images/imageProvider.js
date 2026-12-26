// Image provider abstraction.

export class ImageUploadError extends Error {
  constructor(message, status = 502, cause) {
    super(message);
    this.name = 'ImageUploadError';
    this.status = status;
    this.cause = cause;
  }
}
