import type { PrismaService } from '../prisma/prisma.service.js';
import { DomainWriterRegistry } from '../reference-data/pipeline/domain-writer-registry.js';
import { ReferenceImportCoreService } from '../reference-data/pipeline/reference-import-core.service.js';
import type { ReferenceSourceAdapter } from '../reference-data/pipeline/reference-source-adapter.js';
import { ReferenceSourceRegistry } from '../reference-data/pipeline/reference-source-registry.js';
import { CnfSourceAdapter } from './cnf/cnf-source.adapter.js';
import { NutritionTranslationWriter } from './nutrition-translation.writer.js';
import { UsdaSourceAdapter } from './usda-source.adapter.js';

/** Production registry. USDA is the first adapter. CNF is the second. */
export function createReferenceSourceRegistry(
  extra: readonly ReferenceSourceAdapter[] = [],
): ReferenceSourceRegistry {
  const registry = new ReferenceSourceRegistry();
  registry.register(new UsdaSourceAdapter());
  registry.register(new CnfSourceAdapter());
  for (const adapter of extra) {
    registry.register(adapter);
  }
  return registry;
}

export function createNutritionWriterRegistry(
  prisma: PrismaService,
  linkedFoods?: ConstructorParameters<typeof NutritionTranslationWriter>[1],
): DomainWriterRegistry {
  const writers = new DomainWriterRegistry();
  writers.register(new NutritionTranslationWriter(prisma, linkedFoods));
  return writers;
}

export function createNutritionImportCore(
  prisma: PrismaService,
  extra: readonly ReferenceSourceAdapter[] = [],
  linkedFoods?: ConstructorParameters<typeof NutritionTranslationWriter>[1],
): ReferenceImportCoreService {
  return new ReferenceImportCoreService(
    prisma,
    createReferenceSourceRegistry(extra),
    createNutritionWriterRegistry(prisma, linkedFoods),
  );
}
