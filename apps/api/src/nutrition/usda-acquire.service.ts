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
    try {
      const zipPath =
        request.source === 'download'
          ? await this.download(request, hooks)
          : requireUploadZip(request.zipPath);
      await this.report(
        {
          phase: 'extracting',
          message: `Extracting USDA zip for ${request.datasetId}.`,
          datasetId: request.datasetId,
          datasetIndex: 1,
          datasetCount: 1,
          importId: null,
        },
        hooks,
      );
      const extractDir = join(workDir, 'extracted');
      const zipBytes = await readFile(zipPath);
      await extractUsdaZip(zipBytes, extractDir);
      await discoverUsdaDatasetDirectories(extractDir);

      await this.report(
        {
          phase: 'importing',
          message: `Importing USDA dataset ${request.datasetId}.`,
          datasetId: request.datasetId,
          datasetIndex: 1,
          datasetCount: 1,
          importId: null,
        },
        hooks,
      );
      const result = await this.imports.importFromPath(
        {
          path: extractDir,
          datasetVersion: request.datasetVersion,
          includeBranded: request.includeBranded,
          keepStaging: request.keepStaging,
          requireImportRoot: true,
          managedRoot: workDir,
        },
        {
          onProgress: async (progress) => {
            await this.report(
              fromImportProgress(request.datasetId, progress),
              hooks,
            );
          },
        },
      );
      await this.report(
        {
          phase: 'completed',
          message: `USDA dataset ${request.datasetId} imported.`,
          datasetId: request.datasetId,
          datasetIndex: 1,
          datasetCount: 1,
          importId: result.datasets[0]?.importId ?? null,
        },
        hooks,
      );
      return result;
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'USDA import failed.';
      this.logger.error(message);
      await this.report(
        {
          phase: 'failed',
          message,
          datasetId: request.datasetId,
          datasetIndex: 1,
          datasetCount: 1,
          importId: null,
        },
        hooks,
      );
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
    hooks: AcquireHooks,
  ): Promise<string> {
    if (request.downloadUrl === null) {
      throw new NutritionIngestionError('USDA download URL is missing.');
    }
    await this.report(
      {
        phase: 'downloading',
        message: `Downloading USDA dataset ${request.datasetId}.`,
        datasetId: request.datasetId,
        datasetIndex: 1,
        datasetCount: 1,
        importId: null,
      },
      hooks,
    );
    const zipPath = join(request.workDir, 'dataset.zip');
    await downloadCompleteUsdaZip(this.fetcher, request.downloadUrl, zipPath);
    return zipPath;
  }

  private async report(
    progress: UsdaAcquireProgress,
    hooks: AcquireHooks,
  ): Promise<void> {
    this.logger.log(progress.message);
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
  return {
    phase: progress.phase === 'complete' ? 'completed' : 'importing',
    message: progress.message,
    datasetId,
    datasetIndex: progress.datasetIndex,
    datasetCount: progress.datasetCount,
    importId: progress.importId,
  };
}
