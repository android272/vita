import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { UsdaBulkImportResult } from '../nutrition/usda-bulk-import.service.js';
import { UsdaBulkImportService } from '../nutrition/usda-bulk-import.service.js';
import { NutritionImportAuthorizer } from '../nutrition/nutrition-import.authorizer.js';
import {
  USDA_IMPORT_JOB_NAME,
  USDA_IMPORT_QUEUE_NAME,
  parseUsdaImportJobData,
  type UsdaImportJobData,
} from './usda-import-job.js';

@Injectable()
export class UsdaImportProcessor {
  constructor(
    private readonly authorizer: NutritionImportAuthorizer,
    private readonly imports: UsdaBulkImportService,
  ) {}

  async process(
    job: Job<UsdaImportJobData, UsdaBulkImportResult>,
  ): Promise<UsdaBulkImportResult> {
    if (job.name !== USDA_IMPORT_JOB_NAME) {
      throw new Error(
        `Unknown job "${job.name}" on the ${USDA_IMPORT_QUEUE_NAME} queue.`,
      );
    }
    const data = parseUsdaImportJobData(job.data);
    await this.authorizer.assertCanImport(
      data.requestedByUserId,
      data.activeHouseholdId,
    );
    return this.imports.importFromPath(
      {
        path: data.path,
        datasetVersion: data.datasetVersion,
        includeBranded: data.includeBranded,
        keepStaging: data.keepStaging,
        requireImportRoot: true,
      },
      {
        onProgress: async (progress) => {
          await job.updateProgress(progress);
        },
      },
    );
  }
}
