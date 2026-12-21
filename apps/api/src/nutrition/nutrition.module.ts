import { Module } from '@nestjs/common';
import { NutritionIngestionService } from './nutrition-ingestion.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';

/**
 * Core nutrition ingestion. Staging, translation, and the local USDA
 * bulk import live here. HTTP routes and the BullMQ worker are wired
 * beside this module so a CLI can import without starting a queue.
 */
@Module({
  providers: [NutritionIngestionService, UsdaBulkImportService],
  exports: [NutritionIngestionService, UsdaBulkImportService],
})
export class NutritionModule {}
