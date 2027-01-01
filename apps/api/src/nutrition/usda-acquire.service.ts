import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { officialUsdaDataset, type UsdaDatasetId } from './usda-datasets.js';
import {
  downloadCompleteUsdaZip,
  USDA_DOWNLOAD_FETCHER,
  type UsdaDownloadFetcher,
} from './usda-download.js';
import { discoverUsdaDatasetDirectories } from './usda-files.js';
import {
  acquirePhaseProgress,
  downloadProgressPercent,
  userFacingUsdaError,
} from './usda-progress.js';
import { createUsdaTempDir, removeUsdaTempDir } from './usda-temp.js';
import { extractUsdaZip } from './usda-zip.js';
import type {
  UsdaBulkImportResult,
  UsdaImportProgress,
} from './usda-bulk-import.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';

export type UsdaAcquirePhase =
  | 'queued'
  | 'downloading'
  | 'extracting'
  | 'importing'
  | 'completed'
  | 'failed';

export interface UsdaAcquireProgress {
  phase: UsdaAcquirePhase;
  message: string;
  datasetId: string;
  datasetIndex: number;
  datasetCount: number;
  importId: string | null;
  progressPercent: number;
  stageLabel: string;
  processedRows?: number;
  processedBytes?: number;
  totalBytes?: number | null;
}

export interface UsdaAcquireRequest {
  source: 'download' | 'upload';
  datasetId: string;
  datasetVersion: string;
  downloadUrl: string | null;
  zipPath: string | null;
  workDir: string;
  includeBranded: boolean;
  keepStaging: boolean;
  resumeImportId?: string | null;
}

interface AcquireHooks {
  onProgress?: (progress: UsdaAcquireProgress) => void | Promise<void>;
}

/**
 * Download or unpack one USDA zip, run the existing bulk importer, and
 * delete the temporary zip and extracted CSVs when finished, including on failure.
 */
@Injectable()
export class UsdaAcquireService {
  private readonly logger = new Logger(UsdaAcquireService.name);

  constructor(
    private readonly imports: UsdaBulkImportService,
    @Inject(USDA_DOWNLOAD_FETCHER)
    private readonly fetcher: UsdaDownloadFetcher,
  ) {}

  async acquire(
    request: UsdaAcquireRequest,
    hooks: AcquireHooks = {},
  ): Promise<UsdaBulkImportResult> {
    const workDir = request.workDir;
    let lastProgress = acquireProgress({
      phase: request.source === 'download' ? 'downloading' : 'extracting',
      datasetId: request.datasetId,
      importId: null,
    });
    const report = async (progress: UsdaAcquireProgress): Promise<void> => {
      lastProgress = progress;
      await this.report(progress, hooks);
    };
    let downloadingMs: number | null = request.source === 'download' ? 0 : null;
    let extractingMs: number | null = null;
    try {
      const downloadStarted = Date.now();
      const zipPath =
        request.source === 'download'
          ? await this.download(request, report)
          : requireUploadZip(request.zipPath);
      if (request.source === 'download') {
        downloadingMs = Date.now() - downloadStarted;
      }
      this.logger.log(`Extracting USDA zip for ${request.datasetId}.`);
      await report(
        acquireProgress({
          phase: 'extracting',
          datasetId: request.datasetId,
          importId: null,
        }),
      );
      const extractStarted = Date.now();
      const extractDir = join(workDir, 'extracted');
      const zipBytes = await readFile(zipPath);
      await extractUsdaZip(zipBytes, extractDir);
      await discoverUsdaDatasetDirectories(extractDir);
      extractingMs = Date.now() - extractStarted;

      this.logger.log(`Importing USDA dataset ${request.datasetId}.`);
      await report(
        acquireProgress({
          phase: 'importing',
          datasetId: request.datasetId,
          importId: null,
        }),
      );
      const result =
        request.resumeImportId !== undefined && request.resumeImportId !== null
          ? await this.imports.resumeFromPath(
              {
                importId: request.resumeImportId,
                path: extractDir,
                requireImportRoot: true,
                managedRoot: workDir,
              },
              {
                onProgress: async (progress) => {
                  await report(fromImportProgress(request.datasetId, progress));
                },
              },
            )
          : await this.imports.importFromPath(
              {
                path: extractDir,
                datasetVersion: request.datasetVersion,
                includeBranded: request.includeBranded,
                keepStaging: request.keepStaging,
                requireImportRoot: true,
                managedRoot: workDir,
                acquireDurations: { downloadingMs, extractingMs },
                acquireDatasetId: request.datasetId,
              },
              {
                onProgress: async (progress) => {
                  await report(fromImportProgress(request.datasetId, progress));
                },
              },
            );
      this.logger.log(`USDA dataset ${request.datasetId} imported.`);
      await report(
        acquireProgress({
          phase: 'completed',
          datasetId: request.datasetId,
          importId: result.datasets[0]?.importId ?? null,
        }),
      );
      return result;
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'USDA import failed.';
      this.logger.error(message);
      if (typeof this.imports.recordAcquireFailure === 'function') {
        await this.imports.recordAcquireFailure({
          datasetVersion: request.datasetVersion,
          keepStaging: request.keepStaging,
          importId: lastProgress.importId,
          error,
          downloadingMs,
          extractingMs,
        });
      }
      await report({
        phase: 'failed',
        message: userFacingUsdaError(message) ?? 'USDA import failed.',
        datasetId: request.datasetId,
        datasetIndex: 1,
        datasetCount: 1,
        importId: lastProgress.importId,
        progressPercent: lastProgress.progressPercent,
        stageLabel: 'Failed',
      });
      throw error;
    } finally {
      await removeUsdaTempDir(workDir);
    }
  }

  async prepareDownloadWorkDir(): Promise<string> {
    return createUsdaTempDir();
  }

  private async download(
    request: UsdaAcquireRequest,
    report: (progress: UsdaAcquireProgress) => Promise<void>,
  ): Promise<string> {
    if (request.downloadUrl === null) {
      throw new NutritionIngestionError('USDA download URL is missing.');
    }
    this.logger.log(`Downloading USDA dataset ${request.datasetId}.`);
    await report(
      acquireProgress({
        phase: 'downloading',
        datasetId: request.datasetId,
        importId: null,
        downloadPercent: 5,
      }),
    );
    const zipPath = join(request.workDir, 'dataset.zip');
    let lastPercent = 5;
    await downloadCompleteUsdaZip(
      this.fetcher,
      request.downloadUrl,
      zipPath,
      {},
      async (bytes) => {
        const percent = downloadProgressPercent(
          bytes.receivedBytes,
          bytes.totalBytes,
        );
        if (percent === lastPercent) {
          return;
        }
        lastPercent = percent;
        this.logger.log(
          `Downloaded ${bytes.receivedBytes} bytes${bytes.totalBytes === null ? '' : ` of ${bytes.totalBytes}`} for USDA dataset ${request.datasetId}.`,
        );
        await report(
          acquireProgress({
            phase: 'downloading',
            datasetId: request.datasetId,
            importId: null,
            downloadPercent: percent,
          }),
        );
      },
    );
    await report(
      acquireProgress({
        phase: 'downloading',
        datasetId: request.datasetId,
        importId: null,
        downloadPercent: 25,
      }),
    );
    return zipPath;
  }

  private async report(
    progress: UsdaAcquireProgress,
    hooks: AcquireHooks,
  ): Promise<void> {
    this.logger.log(progress.stageLabel);
    await hooks.onProgress?.(progress);
  }
}

export function downloadRequestForDataset(
  datasetId: UsdaDatasetId,
  workDir: string,
): UsdaAcquireRequest {
  const dataset = officialUsdaDataset(datasetId);
  return {
    source: 'download',
    datasetId: dataset.id,
    datasetVersion: dataset.datasetVersion,
    downloadUrl: dataset.downloadUrl,
    zipPath: null,
    workDir,
    includeBranded: false,
    keepStaging: false,
  };
}

function requireUploadZip(zipPath: string | null): string {
  if (zipPath === null || zipPath.trim() === '') {
    throw new NutritionIngestionError('Uploaded USDA zip path is missing.');
  }
  return zipPath;
}

function fromImportProgress(
  datasetId: string,
  progress: UsdaImportProgress,
): UsdaAcquireProgress {
  const completed = progress.phase === 'complete';
  return {
    phase: completed ? 'completed' : 'importing',
    message: progress.stageLabel,
    datasetId,
    datasetIndex: progress.datasetIndex,
    datasetCount: progress.datasetCount,
    importId: progress.importId,
    progressPercent: progress.progressPercent,
    stageLabel: progress.stageLabel,
    processedRows: progress.processedRows,
    processedBytes: progress.processedBytes,
    totalBytes: progress.totalBytes,
  };
}

function acquireProgress(input: {
  phase: UsdaAcquirePhase;
  datasetId: string;
  importId: string | null;
  downloadPercent?: number;
}): UsdaAcquireProgress {
  const stage = acquirePhaseProgress(input.phase, input.downloadPercent);
  return {
    phase: input.phase,
    message: stage.stageLabel,
    datasetId: input.datasetId,
    datasetIndex: 1,
    datasetCount: 1,
    importId: input.importId,
    progressPercent: stage.progressPercent,
    stageLabel: stage.stageLabel,
  };
}
