import type { PrismaService } from '../prisma/prisma.service.js';
import { NutritionImportCoreService } from './pipeline/nutrition-import-core.service.js';
import type { NutritionSourceAdapter } from './pipeline/nutrition-source-adapter.js';
import { NutritionSourceRegistry } from './pipeline/nutrition-source-registry.js';
import { UsdaSourceAdapter } from './usda-source.adapter.js';

/** Production registry. USDA is the first adapter. */
export function createNutritionSourceRegistry(
  extra: readonly NutritionSourceAdapter[] = [],
): NutritionSourceRegistry {
  const registry = new NutritionSourceRegistry();
  registry.register(new UsdaSourceAdapter());
  for (const adapter of extra) {
    registry.register(adapter);
  }
  return registry;
}

export function createNutritionImportCore(
  prisma: PrismaService,
  extra: readonly NutritionSourceAdapter[] = [],
): NutritionImportCoreService {
  return new NutritionImportCoreService(
    prisma,
    createNutritionSourceRegistry(extra),
  );
}
