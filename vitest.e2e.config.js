import { defineConfig } from 'vitest/config';

// Testy E2E: zbudowana aplikacja (dist/) w prawdziwej przeglądarce Chromium (Playwright).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/e2e/**/*.test.js'],
    testTimeout: 90_000,
    hookTimeout: 90_000,
    fileParallelism: false,
  },
});
