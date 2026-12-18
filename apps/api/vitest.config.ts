import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    exclude: [
      '**/node_modules/**',
      '**/.git/**',
      'test/database.e2e-spec.ts',
      'test/accounts.e2e-spec.ts',
      'test/jobs.e2e-spec.ts',
      'test/modules.e2e-spec.ts',
    ],
  },
});
