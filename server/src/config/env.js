import 'dotenv/config';

// SESSION_SECRET is required unconditionally — Phase 5 wires session
// middleware into every request, and express-session with a missing/empty
// secret would sign cookies with an insecure default. Fail at startup
// instead of silently falling back to a hardcoded value.
const required = ['SESSION_SECRET'];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || '',
  frontendOrigins: (process.env.FRONTEND_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  sessionSecret: process.env.SESSION_SECRET,
  appPublicUrl: process.env.APP_PUBLIC_URL || 'http://localhost:5173',
  apiPublicUrl: process.env.API_PUBLIC_URL || 'http://localhost:4000',
  isProduction: process.env.NODE_ENV === 'production',
};
