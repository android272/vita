import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NutritionIngestionService } from './nutrition-ingestion.service.js';
import { createNutritionSourceRegistry } from './create-nutrition-import-core.js';
import { NutritionImportCoreService } from './pipeline/nutrition-import-core.service.js';
import { NutritionSourceRegistry } from './pipeline/nutrition-source-registry.js';
import { CnfBulkImportService } from './cnf/cnf-bulk-import.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';

/**
 * Core nutrition ingestion. Staging, translation, and the local bulk
 * import live here. HTTP routes and the BullMQ worker are wired
 * beside this module so a CLI can import without starting a queue.
 */
@Module({
  imports: [PrismaModule],
  providers: [
    {
      provide: NutritionSourceRegistry,
      useFactory: () => createNutritionSourceRegistry(),
    },
    {
      provide: NutritionImportCoreService,
      useFactory: (prisma: PrismaService, registry: NutritionSourceRegistry) =>
        new NutritionImportCoreService(prisma, registry),
      inject: [PrismaService, NutritionSourceRegistry],
    },
    {
      provide: NutritionIngestionService,
      useFactory: (prisma: PrismaService, core: NutritionImportCoreService) =>
        new NutritionIngestionService(prisma, core),
      inject: [PrismaService, NutritionImportCoreService],
    },
    {
      provide: UsdaBulkImportService,
      useFactory: (
        prisma: PrismaService,
        ingestion: NutritionIngestionService,
        core: NutritionImportCoreService,
      ) => new UsdaBulkImportService(prisma, ingestion, core),
      inject: [
        PrismaService,
        NutritionIngestionService,
        NutritionImportCoreService,
      ],
    },
    {
      provide: CnfBulkImportService,
      useFactory: (prisma: PrismaService, core: NutritionImportCoreService) =>
        new CnfBulkImportService(prisma, core),
      inject: [PrismaService, NutritionImportCoreService],
    },
  ],
  exports: [
    NutritionIngestionService,
    UsdaBulkImportService,
    CnfBulkImportService,
    NutritionImportCoreService,
    NutritionSourceRegistry,
  ],
})
export class NutritionModule {}
