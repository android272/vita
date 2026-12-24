import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      SESSION_SECRET: 'test-only-session-secret-do-not-use-live',
    },
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    exclude: [
      '**/node_modules/**',
      '**/.git/**',
      'test/database.e2e-spec.ts',
      'test/schema-folder.e2e-spec.ts',
      'test/accounts.e2e-spec.ts',
      'test/auth.e2e-spec.ts',
      'test/jobs.e2e-spec.ts',
      'test/event-jobs.e2e-spec.ts',
      'test/modules.e2e-spec.ts',
      'test/setup.e2e-spec.ts',
      'test/unit-system.e2e-spec.ts',
      'test/foods.e2e-spec.ts',
      'test/food-search.e2e-spec.ts',
      'test/recipes.e2e-spec.ts',
      'test/pantry.e2e-spec.ts',
      'test/meal-plan.e2e-spec.ts',
      'test/shopping.e2e-spec.ts',
      'test/shopping-generate.e2e-spec.ts',
      'test/recipe-photos.e2e-spec.ts',
      'test/settings.e2e-spec.ts',
      'test/platform.e2e-spec.ts',
      'test/files.e2e-spec.ts',
      'test/nutrition-ingestion.e2e-spec.ts',
      'test/usda-import.e2e-spec.ts',
      'test/usda-import-http.e2e-spec.ts',
      'test/usda-import-jobs.e2e-spec.ts',
    ],
  },
});
