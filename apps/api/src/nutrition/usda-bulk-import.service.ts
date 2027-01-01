import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  NutritionImportRunError,
  NutritionIngestionError,
} from './nutrition-ingestion.error.js';
import { NutritionImportReportBuilder } from './pipeline/nutrition-import-report.js';
import { createNutritionImportCore } from './create-nutrition-import-core.js';
import {
  NutritionImportCoreService,
  NutritionImportNotFoundError,
  type NutritionAcquireDurations,
  type NutritionDatasetImportResult,
  type NutritionImportProgress,
} from './pipeline/nutrition-import-core.service.js';
import {
  NutritionIngestionService,
  readNutritionImportId,
  readUsdaDatasetVersion,
  type NutritionImportRecord,
} from './nutrition-ingestion.service.js';
import { discoverUsdaDatasetDirectories } from './usda-files.js';
import { readUsdaImportRoot, resolveUsdaImportDirectory } from './usda-path.js';

export interface UsdaBulkImportRequest {
  path: string;
  datasetVersion: string;
  /** Default false. Branded Foods are not staged or published unless this is true. */
  includeBranded: boolean;
  /**
   * Default false. Raw staging rows are deleted after translation succeeds
   * or fails, unless this is true.
   */
  keepStaging: boolean;
  /**
   * True for the API and the import job. The path must stay inside USDA_IMPORT_ROOT.
   * The CLI sets this false so an operator can pass an absolute path when the root is unset.
   * A configured root is still enforced.
   */
  requireImportRoot: boolean;
  /**
   * When set, the path must stay inside this managed temporary directory.
   * Used by admin download and zip upload. USDA_IMPORT_ROOT is not required.
   */
  managedRoot?: string;
  acquireDurations?: NutritionAcquireDurations;
  acquireDatasetId?: string;
}

export type UsdaImportPhase = NutritionImportProgress['phase'];

export type UsdaImportProgress = NutritionImportProgress;

export interface UsdaDatasetImportResult {
  directory: string;
  importId: string;
  datasetVersion: string;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
  stagingPurgedAt: string | null;
  stagingRowCount: number | null;
  includeBranded: boolean;
  keepStaging: boolean;
  skippedBrandedFoods: number;
  report: NutritionDatasetImportResult['report'];
}

export interface UsdaSkippedDataset {
  directory: string;
  reason: string;
}

export interface UsdaBulkImportResult {
  datasets: UsdaDatasetImportResult[];
  skippedDirectories: UsdaSkippedDataset[];
}

export interface UsdaPruneImportResult {
  importId: string;
  source: 'USDA_FDC';
  datasetVersion: string;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  stagingPurgedAt: string;
  stagingRowCount: number;
  alreadyPurged: boolean;
  rowsDeleted: number;
}

export interface UsdaPruneResult {
  imports: UsdaPruneImportResult[];
  purgedImportCount: number;
  purgedRowCount: number;
}

export { NutritionImportNotFoundError };

interface ImportHooks {
  onProgress?: (progress: UsdaImportProgress) => void | Promise<void>;
}

/**
 * USDA entry point for the shared nutrition import core.
 * It reads a local directory, then lets the core load staging, translate,
 * and purge. It does not download files or call USDA.
 */
@Injectable()
export class UsdaBulkImportService {
  private readonly logger = new Logger(UsdaBulkImportService.name);
  private readonly core: NutritionImportCoreService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestion: NutritionIngestionService,
    core?: NutritionImportCoreService,
  ) {
    this.core = core ?? createNutritionImportCore(prisma);
  }

  /**
   * Check the dataset version and the local path before a job is queued.
   * The worker checks them again. This does not read the CSV bodies.
   */
  async validateRequest(request: UsdaBulkImportRequest): Promise<void> {
    readUsdaDatasetVersion(request.datasetVersion);
    const resolved = await resolveUsdaImportDirectory({
      requestedPath: request.path,
      root: importRoot(request),
      cwd: process.cwd(),
      requireRoot:
        request.managedRoot !== undefined || request.requireImportRoot,
    });
    await discoverUsdaDatasetDirectories(resolved);
  }

  async importFromPath(
    request: UsdaBulkImportRequest,
    hooks: ImportHooks = {},
  ): Promise<UsdaBulkImportResult> {
    const datasetVersion = readUsdaDatasetVersion(request.datasetVersion);
    const includeBranded = request.includeBranded === true;
    const keepStaging = request.keepStaging === true;
    const resolved = await resolveUsdaImportDirectory({
      requestedPath: request.path,
      root: importRoot(request),
      cwd: process.cwd(),
      requireRoot:
        request.managedRoot !== undefined || request.requireImportRoot,
    });
    const imported = await this.core.importFromPath(
      {
        source: 'USDA_FDC',
        path: resolved,
        datasetVersion,
        keepStaging,
        options: {
          includeBranded,
          ...(request.acquireDatasetId === undefined
            ? {}
            : { acquireDatasetId: request.acquireDatasetId }),
        },
        acquireDurations: request.acquireDurations,
      },
      hooks,
    );
    const datasets: UsdaDatasetImportResult[] = imported.datasets.map(
      (dataset) => ({
        directory: dataset.directory,
        importId: dataset.importId,
        datasetVersion: dataset.datasetVersion,
        foodCount: dataset.foodCount,
        nutrientCount: dataset.nutrientCount,
        portionCount: dataset.portionCount,
        stagingPurgedAt: dataset.stagingPurgedAt,
        stagingRowCount: dataset.stagingRowCount,
        includeBranded,
        keepStaging: dataset.keepStaging,
        skippedBrandedFoods: numberMeta(dataset.meta.skippedBrandedFoods),
        report: dataset.report,
      }),
    );
    if (datasets.length === 0) {
      const reasons = imported.skippedDirectories
        .map((row) => row.reason)
        .join(' ');
      throw new NutritionIngestionError(
        `No Foundation Foods or SR Legacy dataset was found under ${resolved}. Branded Foods stay off unless includeBranded is set. ${reasons}`.trim(),
      );
    }
    this.logger.log(
      `USDA import finished: ${datasets.length} dataset${datasets.length === 1 ? '' : 's'}.`,
    );
    return {
      datasets,
      skippedDirectories: imported.skippedDirectories,
    };
  }

  async resumeFromPath(
    request: {
      importId: string;
      path: string;
      requireImportRoot: boolean;
      managedRoot?: string;
    },
    hooks: ImportHooks = {},
  ): Promise<UsdaBulkImportResult> {
    const resolved = await resolveUsdaImportDirectory({
      requestedPath: request.path,
      root: importRoot({
        path: request.path,
        datasetVersion: 'resume',
        includeBranded: false,
        keepStaging: false,
        requireImportRoot: request.requireImportRoot,
        managedRoot: request.managedRoot,
      }),
      cwd: process.cwd(),
      requireRoot:
        request.managedRoot !== undefined || request.requireImportRoot,
    });
    const imported = await this.core.resumeFromPath(
      {
        importId: request.importId,
        path: resolved,
        source: 'USDA_FDC',
      },
      hooks,
    );
    return {
      datasets: imported.datasets.map((dataset) => ({
        directory: dataset.directory,
        importId: dataset.importId,
        datasetVersion: dataset.datasetVersion,
        foodCount: dataset.foodCount,
        nutrientCount: dataset.nutrientCount,
        portionCount: dataset.portionCount,
        stagingPurgedAt: dataset.stagingPurgedAt,
        stagingRowCount: dataset.stagingRowCount,
        includeBranded: false,
        keepStaging: dataset.keepStaging,
        skippedBrandedFoods: numberMeta(dataset.meta.skippedBrandedFoods),
        report: dataset.report,
      })),
      skippedDirectories: imported.skippedDirectories,
    };
  }

  async listImports(limit = 10): Promise<NutritionImportRecord[]> {
    const take = Math.min(Math.max(limit, 1), 50);
    const rows = await this.prisma.nutritionImport.findMany({
      orderBy: { loadedAt: 'desc' },
      take,
    });
    const records: NutritionImportRecord[] = [];
    for (const row of rows) {
      records.push(await this.core.getImport(row.id));
    }
    return records;
  }

  async catalogStatus(): Promise<{
    lastDatasetVersion: string | null;
    lastImportedAt: string | null;
    foodCount: number;
    nutrientCount: number;
    portionCount: number;
  }> {
    const latest = await this.prisma.nutritionImport.findFirst({
      where: { source: 'USDA_FDC', translationStatus: 'SUCCEEDED' },
      orderBy: { translatedAt: 'desc' },
    });
    const foodCount = await this.prisma.food.count({
      where: { source: 'USDA_FDC', deletedAt: null },
    });
    const nutrientCount = await this.prisma.nutrient.count();
    const portionCount = await this.prisma.foodPortion.count({
      where: { food: { source: 'USDA_FDC', deletedAt: null } },
    });
    return {
      lastDatasetVersion: latest?.datasetVersion ?? null,
      lastImportedAt:
        latest?.translatedAt?.toISOString() ??
        latest?.loadedAt.toISOString() ??
        null,
      foodCount,
      nutrientCount,
      portionCount,
    };
  }

  async retainedStaging(): Promise<NutritionImportRecord[]> {
    const rows = await this.prisma.nutritionImport.findMany({
      where: { source: 'USDA_FDC', stagingPurgedAt: null },
      orderBy: { loadedAt: 'desc' },
    });
    const records: NutritionImportRecord[] = [];
    for (const row of rows) {
      records.push(await this.ingestion.getUsdaImport(row.id));
    }
    return records;
  }

  async recordAcquireFailure(input: {
    datasetVersion: string;
    keepStaging: boolean;
    importId: string | null;
    error: unknown;
    downloadingMs: number | null;
    extractingMs: number | null;
  }): Promise<void> {
    if (input.importId !== null) {
      await this.core.saveAcquireDurations(input.importId, {
        downloadingMs: input.downloadingMs,
        extractingMs: input.extractingMs,
      });
      return;
    }
    if (
      input.error instanceof NutritionImportRunError &&
      input.error.importId
    ) {
      await this.core.saveAcquireDurations(input.error.importId, {
        downloadingMs: input.downloadingMs,
        extractingMs: input.extractingMs,
      });
      return;
    }
    const builder = new NutritionImportReportBuilder();
    builder.setAcquireDurations({
      downloadingMs: input.downloadingMs,
      extractingMs: input.extractingMs,
    });
    builder.markFailed(
      input.extractingMs === null ? 'downloading' : 'extracting',
    );
    const message =
      input.error instanceof Error
        ? input.error.message
        : 'USDA import failed.';
    await this.prisma.nutritionImport.create({
      data: {
        source: 'USDA_FDC',
        datasetVersion: readUsdaDatasetVersion(input.datasetVersion),
        loadedAt: new Date(),
        translationStatus: 'FAILED',
        errorMessage: message.slice(0, 4000),
        errorDetails: message.slice(0, 8000),
        keepStaging: input.keepStaging,
        stagingPurgedAt: new Date(),
        stagingRowCount: 0,
        report: builder.snapshot() as never,
      },
    });
  }

  async resumeAcquireDatasetId(importId: string): Promise<string | null> {
    return this.core.resumeAcquireDatasetId(importId);
  }

  async getImport(importId: string): Promise<NutritionImportRecord> {
    try {
      return await this.core.getImport(importId);
    } catch (error: unknown) {
      if (
        error instanceof NutritionIngestionError &&
        error.message.endsWith('was not found.')
      ) {
        throw new NutritionImportNotFoundError(readNutritionImportId(importId));
      }
      throw error;
    }
  }

  /**
   * Delete raw staging rows for retained or failed USDA imports.
   * The NutritionImport audit row stays. Catalog foods stay.
   * Omit importId to purge every USDA import that still has staging.
   */
  async pruneStaging(importId?: string): Promise<UsdaPruneResult> {
    const result = await this.core.pruneStaging({
      importId,
      source: 'USDA_FDC',
    });
    return {
      imports: result.imports.map((row) => {
        if (row.source !== 'USDA_FDC') {
          throw new NutritionIngestionError(
            `Nutrition import ${row.importId} is ${row.source}. This prune command deletes USDA staging rows.`,
          );
        }
        return { ...row, source: 'USDA_FDC' };
      }),
      purgedImportCount: result.purgedImportCount,
      purgedRowCount: result.purgedRowCount,
    };
  }
}

function importRoot(request: UsdaBulkImportRequest): string | null {
  if (request.managedRoot !== undefined && request.managedRoot.trim() !== '') {
    return request.managedRoot;
  }
  return readUsdaImportRoot();
}

function numberMeta(
  value: string | number | boolean | null | undefined,
): number {
  return typeof value === 'number' ? value : 0;
}
