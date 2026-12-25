import { Module } from '@nestjs/common';
import { NutritionImportAuthModule } from '../nutrition/nutrition-import-auth.module.js';
import { NutritionModule } from '../nutrition/nutrition.module.js';
import { UsdaAcquireService } from '../nutrition/usda-acquire.service.js';
import {
  HttpUsdaDownloadFetcher,
  USDA_DOWNLOAD_FETCHER,
} from '../nutrition/usda-download.js';
import { UsdaOverviewService } from '../nutrition/usda-overview.service.js';
import { UsdaImportProcessor } from './usda-import.processor.js';
import { UsdaImportQueueService } from './usda-import-queue.service.js';

/**
 * BullMQ queue for the USDA bulk import.
 * The worker calls NutritionIngestionService through UsdaBulkImportService.
 * Download and zip upload reuse that importer after the admin triggers a job.
 */
@Module({
  imports: [NutritionModule, NutritionImportAuthModule],
  providers: [
    UsdaImportProcessor,
    UsdaImportQueueService,
    UsdaAcquireService,
    UsdaOverviewService,
    HttpUsdaDownloadFetcher,
    {
      provide: USDA_DOWNLOAD_FETCHER,
      useExisting: HttpUsdaDownloadFetcher,
    },
  ],
  exports: [
    UsdaImportQueueService,
    UsdaOverviewService,
    NutritionModule,
    NutritionImportAuthModule,
  ],
})
export class UsdaImportJobModule {}
