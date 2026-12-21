import { Module } from '@nestjs/common';
import { NutritionImportAuthModule } from '../nutrition/nutrition-import-auth.module.js';
import { NutritionModule } from '../nutrition/nutrition.module.js';
import { UsdaImportProcessor } from './usda-import.processor.js';
import { UsdaImportQueueService } from './usda-import-queue.service.js';

/**
 * BullMQ queue for the USDA bulk import.
 * The worker calls NutritionIngestionService through UsdaBulkImportService.
 */
@Module({
  imports: [NutritionModule, NutritionImportAuthModule],
  providers: [UsdaImportProcessor, UsdaImportQueueService],
  exports: [UsdaImportQueueService, NutritionModule, NutritionImportAuthModule],
})
export class UsdaImportJobModule {}
