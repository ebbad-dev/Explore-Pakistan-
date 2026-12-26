import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    hookTimeout: 180_000,
    testTimeout: 30_000,
    setupFiles: ['./tests/setup.js'],
    // Not a production secret — env.js requires SESSION_SECRET to be set at all
    env: {
      SESSION_SECRET: 'vitest-only-session-secret-never-used-outside-tests',
      MONGODB_URI: '',
      EMAIL_PROVIDER_API_KEY: '',
      EMAIL_FROM: '',
      GROQ_API_KEY: '',
      CLOUDINARY_CLOUD_NAME: '',
      CLOUDINARY_API_KEY: '',
      CLOUDINARY_API_SECRET: '',
      SAFEPAY_ENV: '',
      SAFEPAY_API_KEY: '',
      SAFEPAY_SECRET_KEY: '',
      SAFEPAY_WEBHOOK_SECRET: '',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
    },
  },
});
