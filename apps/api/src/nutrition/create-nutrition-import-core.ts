import type { PrismaService } from '../prisma/prisma.service.js';
import { NutritionImportCoreService } from './pipeline/nutrition-import-core.service.js';
import type { NutritionSourceAdapter } from './pipeline/nutrition-source-adapter.js';
import { NutritionSourceRegistry } from './pipeline/nutrition-source-registry.js';
import { CnfSourceAdapter } from './cnf/cnf-source.adapter.js';
import { UsdaSourceAdapter } from './usda-source.adapter.js';

/** Production registry. USDA is the first adapter. CNF is the second. */
export function createNutritionSourceRegistry(
  extra: readonly NutritionSourceAdapter[] = [],
): NutritionSourceRegistry {
  const registry = new NutritionSourceRegistry();
  registry.register(new UsdaSourceAdapter());
  registry.register(new CnfSourceAdapter());
  for (const adapter of extra) {
    registry.register(adapter);
  }
  return registry;
}

export function createNutritionImportCore(
  prisma: PrismaService,
  extra: readonly NutritionSourceAdapter[] = [],
  linkedFoods?: ConstructorParameters<typeof NutritionImportCoreService>[2],
): NutritionImportCoreService {
  return new NutritionImportCoreService(
    prisma,
    createNutritionSourceRegistry(extra),
    linkedFoods,
  );
}
