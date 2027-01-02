import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { LinkedFoodService } from '../catalog/linked-food.service.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NutritionIngestionService } from './nutrition-ingestion.service.js';
import {
  createNutritionWriterRegistry,
  createReferenceSourceRegistry,
} from './create-nutrition-import-core.js';
import { ReferenceImportCoreService } from '../reference-data/pipeline/reference-import-core.service.js';
import { ReferenceSourceRegistry } from '../reference-data/pipeline/reference-source-registry.js';
import { CnfBulkImportService } from './cnf/cnf-bulk-import.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';

/**
 * Core nutrition ingestion. Staging, translation, and the local bulk
 * import live here. HTTP routes and the BullMQ worker are wired
 * beside this module so a CLI can import without starting a queue.
 */
@Module({
  imports: [PrismaModule, CatalogModule],
  providers: [
    {
      provide: ReferenceSourceRegistry,
      useFactory: () => createReferenceSourceRegistry(),
    },
    {
      provide: ReferenceImportCoreService,
      useFactory: (
        prisma: PrismaService,
        registry: ReferenceSourceRegistry,
        linkedFoods: LinkedFoodService,
      ) =>
        new ReferenceImportCoreService(
          prisma,
          registry,
          createNutritionWriterRegistry(prisma, linkedFoods),
        ),
      inject: [PrismaService, ReferenceSourceRegistry, LinkedFoodService],
    },
    {
      provide: NutritionIngestionService,
      useFactory: (prisma: PrismaService, core: ReferenceImportCoreService) =>
        new NutritionIngestionService(prisma, core),
      inject: [PrismaService, ReferenceImportCoreService],
    },
    {
      provide: UsdaBulkImportService,
      useFactory: (
        prisma: PrismaService,
        ingestion: NutritionIngestionService,
        core: ReferenceImportCoreService,
      ) => new UsdaBulkImportService(prisma, ingestion, core),
      inject: [
        PrismaService,
        NutritionIngestionService,
        ReferenceImportCoreService,
      ],
    },
    {
      provide: CnfBulkImportService,
      useFactory: (
        prisma: PrismaService,
        core: ReferenceImportCoreService,
        linkedFoods: LinkedFoodService,
      ) => new CnfBulkImportService(prisma, core, linkedFoods),
      inject: [PrismaService, ReferenceImportCoreService, LinkedFoodService],
    },
  ],
  exports: [
    NutritionIngestionService,
    UsdaBulkImportService,
    CnfBulkImportService,
    ReferenceImportCoreService,
    ReferenceSourceRegistry,
  ],
})
export class NutritionModule {}
