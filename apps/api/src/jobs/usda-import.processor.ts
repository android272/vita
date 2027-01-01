import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { NutritionBulkImportResult } from '../nutrition/pipeline/nutrition-import-core.service.js';
import type { UsdaBulkImportResult } from '../nutrition/usda-bulk-import.service.js';
import { UsdaBulkImportService } from '../nutrition/usda-bulk-import.service.js';
import { UsdaAcquireService } from '../nutrition/usda-acquire.service.js';
import { CnfAcquireService } from '../nutrition/cnf/cnf-acquire.service.js';
import { CnfBulkImportService } from '../nutrition/cnf/cnf-bulk-import.service.js';
import { NutritionImportAuthorizer } from '../nutrition/nutrition-import.authorizer.js';
import {
  CNF_ACQUIRE_JOB_NAME,
  CNF_IMPORT_JOB_NAME,
  USDA_ACQUIRE_JOB_NAME,
  USDA_IMPORT_JOB_NAME,
  USDA_IMPORT_QUEUE_NAME,
  parseCnfAcquireJobData,
  parseCnfImportJobData,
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
    private readonly cnfImports: CnfBulkImportService,
    private readonly cnfAcquire: CnfAcquireService,
  ) {}

  async process(
    job: Job<
      UsdaQueueJobData,
      UsdaBulkImportResult | NutritionBulkImportResult
    >,
  ): Promise<UsdaBulkImportResult | NutritionBulkImportResult> {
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
    if (job.name === CNF_IMPORT_JOB_NAME) {
      const data = parseCnfImportJobData(job.data);
      await this.authorizer.assertCanImport(
        data.requestedByUserId,
        data.activeHouseholdId,
      );
      return this.cnfImports.importFromPath(
        {
          path: data.path,
          datasetVersion: data.datasetVersion,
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
    if (job.name === CNF_ACQUIRE_JOB_NAME) {
      const data = parseCnfAcquireJobData(job.data);
      await this.authorizer.assertCanImport(
        data.requestedByUserId,
        data.activeHouseholdId,
      );
      return this.cnfAcquire.acquire(
        {
          source: data.source,
          datasetId: data.datasetId,
          datasetVersion: data.datasetVersion,
          downloadUrl: data.downloadUrl,
          zipPath: data.zipPath,
          workDir: data.workDir,
          keepStaging: data.keepStaging,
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
