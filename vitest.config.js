import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.{js,jsx}'],
    setupFiles: ['./src/test-setup.js'],
    // Pages are tested without the sign-in gate in front of them; src/authGate.test.jsx turns it back on.
    env: { VITE_AUTH_GATE: 'off' },
    // Every test file mounts the whole app in its own jsdom worker. One worker per core (the default)
    // ran a busy 16 GB machine out of memory mid-run; four keep the full suite steady at a similar speed.
    maxWorkers: 4,
  },
});
