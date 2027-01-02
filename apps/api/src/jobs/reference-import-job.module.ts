import { Module } from '@nestjs/common';
import { NutritionImportAuthModule } from '../nutrition/nutrition-import-auth.module.js';
import { NutritionModule } from '../nutrition/nutrition.module.js';
import { CnfAcquireService } from '../nutrition/cnf/cnf-acquire.service.js';
import {
  CNF_DOWNLOAD_FETCHER,
  HttpCnfDownloadFetcher,
} from '../nutrition/cnf/cnf-download.js';
import { CnfOverviewService } from '../nutrition/cnf/cnf-overview.service.js';
import { UsdaAcquireService } from '../nutrition/usda-acquire.service.js';
import {
  HttpUsdaDownloadFetcher,
  USDA_DOWNLOAD_FETCHER,
} from '../nutrition/usda-download.js';
import { UsdaOverviewService } from '../nutrition/usda-overview.service.js';
import { ReferenceImportProcessor } from './reference-import.processor.js';
import { ReferenceImportQueueService } from './reference-import-queue.service.js';

/**
 * BullMQ queue for the USDA bulk import.
 * The worker calls NutritionIngestionService through UsdaBulkImportService.
 * Download and zip upload reuse that importer after the admin triggers a job.
 */
@Module({
  imports: [NutritionModule, NutritionImportAuthModule],
  providers: [
    ReferenceImportProcessor,
    ReferenceImportQueueService,
    UsdaAcquireService,
    UsdaOverviewService,
    CnfAcquireService,
    CnfOverviewService,
    HttpUsdaDownloadFetcher,
    HttpCnfDownloadFetcher,
    {
      provide: USDA_DOWNLOAD_FETCHER,
      useExisting: HttpUsdaDownloadFetcher,
    },
    {
      provide: CNF_DOWNLOAD_FETCHER,
      useExisting: HttpCnfDownloadFetcher,
    },
  ],
  exports: [
    ReferenceImportQueueService,
    UsdaOverviewService,
    CnfOverviewService,
    NutritionModule,
    NutritionImportAuthModule,
  ],
})
export class ReferenceImportJobModule {}
