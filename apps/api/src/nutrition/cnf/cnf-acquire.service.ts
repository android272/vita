import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import type { ReferenceImportProgress } from '../../reference-data/pipeline/reference-import-core.service.js';
import type { CnfBulkImportResult } from './cnf-bulk-import.service.js';
import { createUsdaTempDir, removeUsdaTempDir } from '../usda-temp.js';
import { CnfBulkImportService } from './cnf-bulk-import.service.js';
import { officialCnfDataset, type CnfDatasetId } from './cnf-datasets.js';
import {
  CNF_DOWNLOAD_FETCHER,
  downloadCompleteCnfZip,
  type CnfDownloadFetcher,
} from './cnf-download.js';
import { discoverCnfDatasetDirectories } from './cnf-files.js';
import {
  acquirePhaseProgress,
  downloadProgressPercent,
  userFacingCnfError,
} from './cnf-progress.js';
import { extractCnfZip } from './cnf-zip.js';

export type CnfAcquirePhase =
  | 'queued'
  | 'downloading'
  | 'extracting'
  | 'importing'
  | 'completed'
  | 'failed';

export interface CnfAcquireProgress {
  phase: CnfAcquirePhase;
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

export interface CnfAcquireRequest {
  source: 'download' | 'upload';
  datasetId: string;
  datasetVersion: string;
  downloadUrl: string | null;
  zipPath: string | null;
  workDir: string;
  keepStaging: boolean;
}

interface AcquireHooks {
  onProgress?: (progress: CnfAcquireProgress) => void | Promise<void>;
}

/**
 * Download or unpack one CNF zip, run the existing bulk importer, and
 * delete the temporary zip and extracted CSVs when finished, including on failure.
 */
@Injectable()
export class CnfAcquireService {
  private readonly logger = new Logger(CnfAcquireService.name);

  constructor(
    private readonly imports: CnfBulkImportService,
    @Inject(CNF_DOWNLOAD_FETCHER)
    private readonly fetcher: CnfDownloadFetcher,
  ) {}

  async acquire(
    request: CnfAcquireRequest,
    hooks: AcquireHooks = {},
  ): Promise<CnfBulkImportResult> {
    const workDir = request.workDir;
    let lastProgress = acquireProgress({
      phase: request.source === 'download' ? 'downloading' : 'extracting',
      datasetId: request.datasetId,
      importId: null,
    });
    const report = async (progress: CnfAcquireProgress): Promise<void> => {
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
      this.logger.log(`Extracting CNF zip for ${request.datasetId}.`);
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
      await extractCnfZip(zipBytes, extractDir);
      await discoverCnfDatasetDirectories(extractDir);
      extractingMs = Date.now() - extractStarted;

      this.logger.log(`Importing CNF dataset ${request.datasetId}.`);
      await report(
        acquireProgress({
          phase: 'importing',
          datasetId: request.datasetId,
          importId: null,
        }),
      );
      const result = await this.imports.importFromPath(
        {
          path: extractDir,
          datasetVersion: request.datasetVersion,
          keepStaging: request.keepStaging,
          requireImportRoot: true,
          managedRoot: workDir,
          acquireDurations: { downloadingMs, extractingMs },
        },
        {
          onProgress: async (progress) => {
            await report(fromImportProgress(request.datasetId, progress));
          },
        },
      );
      this.logger.log(`CNF dataset ${request.datasetId} imported.`);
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
        error instanceof Error ? error.message : 'CNF import failed.';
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
        message: userFacingCnfError(message) ?? 'CNF import failed.',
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
    request: CnfAcquireRequest,
    report: (progress: CnfAcquireProgress) => Promise<void>,
  ): Promise<string> {
    if (request.downloadUrl === null) {
      throw new NutritionIngestionError('CNF download URL is missing.');
    }
    this.logger.log(`Downloading CNF dataset ${request.datasetId}.`);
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
    await downloadCompleteCnfZip(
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
        this.logger.log(`Downloaded CNF dataset ${request.datasetId}.`);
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
    progress: CnfAcquireProgress,
    hooks: AcquireHooks,
  ): Promise<void> {
    this.logger.log(progress.stageLabel);
    await hooks.onProgress?.(progress);
  }
}

export function downloadRequestForCnfDataset(
  datasetId: CnfDatasetId,
  workDir: string,
): CnfAcquireRequest {
  const dataset = officialCnfDataset(datasetId);
  return {
    source: 'download',
    datasetId: dataset.id,
    datasetVersion: dataset.datasetVersion,
    downloadUrl: dataset.downloadUrl,
    zipPath: null,
    workDir,
    keepStaging: false,
  };
}

function requireUploadZip(zipPath: string | null): string {
  if (zipPath === null || zipPath.trim() === '') {
    throw new NutritionIngestionError('Uploaded CNF zip path is missing.');
  }
  return zipPath;
}

function fromImportProgress(
  datasetId: string,
  progress: ReferenceImportProgress,
): CnfAcquireProgress {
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
  phase: CnfAcquirePhase;
  datasetId: string;
  importId: string | null;
  downloadPercent?: number;
}): CnfAcquireProgress {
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
