import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', '**/dist/**'],
    hookTimeout: 60_000,
    testTimeout: 60_000,
  },
});
