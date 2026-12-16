import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'apps/worker/src/**/*.test.ts',
      'apps/web/src/lib/**/*.test.ts',
      'apps/web/src/server/**/*.test.ts',
      'config/**/*.test.ts',
    ],
    environment: 'node',
  },
});
