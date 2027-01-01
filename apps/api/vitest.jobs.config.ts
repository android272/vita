import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'test/jobs.e2e-spec.ts',
      'test/event-jobs.e2e-spec.ts',
      'test/usda-import-jobs.e2e-spec.ts',
      'test/cnf-import-jobs.e2e-spec.ts',
      'test/linked-food-jobs.e2e-spec.ts',
    ],
    fileParallelism: false,
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
