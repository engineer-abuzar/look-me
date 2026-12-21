import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts', 'src/**/*.int.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
