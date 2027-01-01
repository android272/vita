import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { UsdaBulkImportResult } from '../nutrition/usda-bulk-import.service.js';
import { UsdaBulkImportService } from '../nutrition/usda-bulk-import.service.js';
import { UsdaAcquireService } from '../nutrition/usda-acquire.service.js';
import { NutritionImportAuthorizer } from '../nutrition/nutrition-import.authorizer.js';
import {
  USDA_ACQUIRE_JOB_NAME,
  USDA_IMPORT_JOB_NAME,
  USDA_IMPORT_QUEUE_NAME,
  parseUsdaAcquireJobData,
  parseUsdaImportJobData,
  type UsdaQueueJobData,
} from './usda-import-job.js';

@Injectable()
export class UsdaImportProcessor {
  constructor(
    private readonly authorizer: NutritionImportAuthorizer,
    private readonly imports: UsdaBulkImportService,
    private readonly acquire: UsdaAcquireService,
  ) {}

  async process(
    job: Job<UsdaQueueJobData, UsdaBulkImportResult>,
  ): Promise<UsdaBulkImportResult> {
    if (job.name === USDA_IMPORT_JOB_NAME) {
      const data = parseUsdaImportJobData(job.data);
      await this.authorizer.assertCanImport(
        data.requestedByUserId,
        data.activeHouseholdId,
      );
      if (data.resumeImportId !== undefined && data.resumeImportId !== null) {
        return this.imports.resumeFromPath(
          {
            importId: data.resumeImportId,
            path: data.path,
            requireImportRoot: true,
          },
          {
            onProgress: throttleJobProgress(async (progress) => {
              await job.updateProgress(progress);
            }),
          },
        );
      }
      return this.imports.importFromPath(
        {
          path: data.path,
          datasetVersion: data.datasetVersion,
          includeBranded: data.includeBranded,
          keepStaging: data.keepStaging,
          requireImportRoot: true,
        },
        {
          onProgress: throttleJobProgress(async (progress) => {
            await job.updateProgress(progress);
          }),
        },
      );
    }
    if (job.name === USDA_ACQUIRE_JOB_NAME) {
      const data = parseUsdaAcquireJobData(job.data);
      await this.authorizer.assertCanImport(
        data.requestedByUserId,
        data.activeHouseholdId,
      );
      return this.acquire.acquire(
        {
          source: data.source,
          datasetId: data.datasetId,
          datasetVersion: data.datasetVersion,
          downloadUrl: data.downloadUrl,
          zipPath: data.zipPath,
          workDir: data.workDir,
          includeBranded: data.includeBranded,
          keepStaging: data.keepStaging,
          resumeImportId: data.resumeImportId ?? null,
        },
        {
          onProgress: throttleJobProgress(async (progress) => {
            await job.updateProgress({
              ...progress,
              datasetIndex: data.datasetIndex,
              datasetCount: data.datasetCount,
            });
          }),
        },
      );
    }
    throw new Error(
      `Unknown job "${job.name}" on the ${USDA_IMPORT_QUEUE_NAME} queue.`,
    );
  }
}

function throttleJobProgress<T extends { phase: string }>(
  write: (progress: T) => Promise<void>,
): (progress: T) => Promise<void> {
  let lastWrite = 0;
  let lastPhase = '';
  return async (progress: T) => {
    const now = Date.now();
    if (progress.phase === lastPhase && now - lastWrite < 500) {
      return;
    }
    lastPhase = progress.phase;
    lastWrite = now;
    await write(progress);
  };
}
