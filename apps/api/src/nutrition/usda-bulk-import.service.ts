import { Injectable, Logger } from '@nestjs/common';
import { basename } from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { deleteUsdaStagingRows } from './nutrition-write.js';
import { tryWithUsdaStagingLoadLock } from './usda-staging-lock.js';
import {
  NutritionIngestionService,
  readNutritionImportId,
  readUsdaDatasetVersion,
  type NutritionImportRecord,
} from './nutrition-ingestion.service.js';
import {
  discoverUsdaDatasetDirectories,
  prepareUsdaFiles,
  readUsdaDatasetFiles,
  UsdaBrandedOnlyDatasetError,
} from './usda-files.js';
import { readUsdaImportRoot, resolveUsdaImportDirectory } from './usda-path.js';
import { importPhaseProgress } from './usda-progress.js';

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
}

export type UsdaImportPhase =
  'discover' | 'read' | 'stage' | 'translate' | 'purge' | 'complete';

export interface UsdaImportProgress {
  phase: UsdaImportPhase;
  message: string;
  datasetIndex: number;
  datasetCount: number;
  importId: string | null;
  progressPercent: number;
  stageLabel: string;
}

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

export class NutritionImportNotFoundError extends NutritionIngestionError {
  constructor(id: string) {
    super(`Nutrition import ${id} was not found.`);
    this.name = 'NutritionImportNotFoundError';
  }
}

interface ImportHooks {
  onProgress?: (progress: UsdaImportProgress) => void | Promise<void>;
}

/**
 * Reads USDA FoodData Central CSV files from a local directory, loads staging,
 * and runs the USDA translator. It does not download files or call USDA.
 * Staging rows are deleted after translation succeeds or fails unless
 * keepStaging is set.
 */
@Injectable()
export class UsdaBulkImportService {
  private readonly logger = new Logger(UsdaBulkImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ingestion: NutritionIngestionService,
  ) {}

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
    const directories = await discoverUsdaDatasetDirectories(resolved);
    await this.purgeLeftoverStaging();
    this.logger.log(
      `Found ${directories.length} USDA dataset director${directories.length === 1 ? 'y' : 'ies'} in ${resolved}.`,
    );
    await this.report(
      importProgress({
        phase: 'discover',
        datasetIndex: 0,
        datasetCount: directories.length,
        importId: null,
      }),
      hooks,
    );

    const datasets: UsdaDatasetImportResult[] = [];
    const skippedDirectories: UsdaSkippedDataset[] = [];
    for (const [index, directory] of directories.entries()) {
      const datasetIndex = index + 1;
      try {
        const imported = await this.importDirectory({
          directory,
          datasetVersion: versionForDataset(
            datasetVersion,
            directory,
            directories.length,
          ),
          includeBranded,
          keepStaging,
          datasetIndex,
          datasetCount: directories.length,
          hooks,
        });
        if (imported === null) {
          const reason = `USDA directory ${directory} contains only Branded Foods. Set includeBranded to import it.`;
          skippedDirectories.push({ directory, reason });
          this.logger.log(
            `Skipped ${directory}: only Branded Foods are present and includeBranded is off.`,
          );
          await this.report(
            importProgress({
              phase: 'read',
              datasetIndex,
              datasetCount: directories.length,
              importId: null,
            }),
            hooks,
          );
          continue;
        }
        datasets.push(imported);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'USDA import failed.';
        const detailed = message.includes(directory)
          ? message
          : `USDA import of ${directory} failed: ${message}`;
        this.logger.error(detailed);
        throw new NutritionIngestionError(detailed);
      }
    }

    if (datasets.length === 0) {
      const reasons = skippedDirectories.map((row) => row.reason).join(' ');
      throw new NutritionIngestionError(
        `No Foundation Foods or SR Legacy dataset was found under ${resolved}. Branded Foods stay off unless includeBranded is set. ${reasons}`.trim(),
      );
    }

    this.logger.log(
      `USDA import finished: ${datasets.length} dataset${datasets.length === 1 ? '' : 's'}.`,
    );
    await this.report(
      importProgress({
        phase: 'complete',
        datasetIndex: datasets.length,
        datasetCount: directories.length,
        importId: datasets[datasets.length - 1]?.importId ?? null,
      }),
      hooks,
    );
    return { datasets, skippedDirectories };
  }

  async listImports(limit = 20): Promise<NutritionImportRecord[]> {
    const take = Math.min(Math.max(limit, 1), 50);
    const rows = await this.prisma.nutritionImport.findMany({
      where: { source: 'USDA_FDC' },
      orderBy: { loadedAt: 'desc' },
      take,
    });
    const records: NutritionImportRecord[] = [];
    for (const row of rows) {
      records.push(await this.ingestion.getUsdaImport(row.id));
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

  async getImport(importId: string): Promise<NutritionImportRecord> {
    try {
      return await this.ingestion.getUsdaImport(importId);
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
   * Delete raw staging rows for retained or failed imports.
   * The NutritionImport audit row stays. Catalog foods stay.
   * Omit importId to purge every import that still has staging.
   */
  async pruneStaging(importId?: string): Promise<UsdaPruneResult> {
    if (importId !== undefined) {
      const one = await this.purgeImport(importId);
      return {
        imports: [one],
        purgedImportCount: one.alreadyPurged ? 0 : 1,
        purgedRowCount: one.rowsDeleted,
      };
    }

    const pending = await this.prisma.nutritionImport.findMany({
      where: { stagingPurgedAt: null, source: 'USDA_FDC' },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    if (pending.length === 0) {
      this.logger.log('No nutrition import staging was waiting to be purged.');
      return { imports: [], purgedImportCount: 0, purgedRowCount: 0 };
    }

    const imports: UsdaPruneImportResult[] = [];
    for (const row of pending) {
      imports.push(await this.purgeImport(row.id));
    }
    const purgedRowCount = imports.reduce(
      (sum, row) => sum + row.rowsDeleted,
      0,
    );
    this.logger.log(
      `Purged staging for ${imports.length} nutrition import${imports.length === 1 ? '' : 's'} (${purgedRowCount} rows).`,
    );
    return {
      imports,
      purgedImportCount: imports.length,
      purgedRowCount,
    };
  }

  private async importDirectory(input: {
    directory: string;
    datasetVersion: string;
    includeBranded: boolean;
    keepStaging: boolean;
    datasetIndex: number;
    datasetCount: number;
    hooks: ImportHooks;
  }): Promise<UsdaDatasetImportResult | null> {
    const files = await readUsdaDatasetFiles(input.directory);
    const bytes = Object.values(files).reduce(
      (sum, text) => sum + Buffer.byteLength(text, 'utf8'),
      0,
    );
    this.logger.log(
      `Read ${Object.keys(files).length} USDA files (${bytes} bytes) from ${input.directory} (${input.datasetIndex} of ${input.datasetCount}).`,
    );
    await this.report(
      importProgress({
        phase: 'read',
        datasetIndex: input.datasetIndex,
        datasetCount: input.datasetCount,
        importId: null,
      }),
      input.hooks,
    );

    let prepared;
    try {
      prepared = prepareUsdaFiles(input.directory, files, input.includeBranded);
    } catch (error: unknown) {
      if (error instanceof UsdaBrandedOnlyDatasetError) {
        return null;
      }
      throw error;
    }
    if (prepared.skippedBrandedFoods > 0) {
      this.logger.log(
        `Skipped ${prepared.skippedBrandedFoods} branded foods in ${input.directory} because includeBranded is off.`,
      );
    }

    const staged = await this.ingestion.loadUsdaStaging({
      datasetVersion: input.datasetVersion,
      files: prepared.files,
      keepStaging: input.keepStaging,
    });
    this.logger.log(`Staged USDA import ${staged.id} from ${input.directory}.`);
    await this.report(
      importProgress({
        phase: 'stage',
        datasetIndex: input.datasetIndex,
        datasetCount: input.datasetCount,
        importId: staged.id,
      }),
      input.hooks,
    );

    try {
      const translated = await this.ingestion.translateUsdaImport(staged.id, {
        includeBranded: input.includeBranded,
      });
      this.logger.log(
        `Translated USDA import ${staged.id}: ${translated.foodCount} foods, ${translated.nutrientCount} nutrients, ${translated.portionCount} portions.`,
      );
      await this.report(
        importProgress({
          phase: 'translate',
          datasetIndex: input.datasetIndex,
          datasetCount: input.datasetCount,
          importId: staged.id,
        }),
        input.hooks,
      );

      if (input.keepStaging) {
        this.logger.log(
          `Kept staging for USDA import ${staged.id} because keepStaging is set.`,
        );
        await this.report(
          importProgress({
            phase: 'purge',
            datasetIndex: input.datasetIndex,
            datasetCount: input.datasetCount,
            importId: staged.id,
          }),
          input.hooks,
        );
        return {
          directory: input.directory,
          importId: staged.id,
          datasetVersion: translated.import.datasetVersion,
          foodCount: translated.foodCount,
          nutrientCount: translated.nutrientCount,
          portionCount: translated.portionCount,
          stagingPurgedAt: null,
          stagingRowCount: null,
          includeBranded: input.includeBranded,
          keepStaging: true,
          skippedBrandedFoods: prepared.skippedBrandedFoods,
        };
      }

      const purged = await this.purgeImport(staged.id);
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows for USDA import ${staged.id}.`,
      );
      await this.report(
        importProgress({
          phase: 'purge',
          datasetIndex: input.datasetIndex,
          datasetCount: input.datasetCount,
          importId: staged.id,
        }),
        input.hooks,
      );
      return {
        directory: input.directory,
        importId: staged.id,
        datasetVersion: translated.import.datasetVersion,
        foodCount: translated.foodCount,
        nutrientCount: translated.nutrientCount,
        portionCount: translated.portionCount,
        stagingPurgedAt: purged.stagingPurgedAt,
        stagingRowCount: purged.stagingRowCount,
        includeBranded: input.includeBranded,
        keepStaging: false,
        skippedBrandedFoods: prepared.skippedBrandedFoods,
      };
    } catch (error: unknown) {
      if (!input.keepStaging) {
        await this.purgeFailedImport(staged.id);
      } else {
        this.logger.log(
          `Kept staging for failed USDA import ${staged.id} because keepStaging is set.`,
        );
      }
      throw error;
    }
  }

  /**
   * Remove staging left by earlier failed imports and by LOADING rows whose
   * process crashed. Staging kept with keepStaging stays until a manual prune.
   * A LOADING import that still holds its load lock is left alone.
   */
  private async purgeLeftoverStaging(): Promise<void> {
    await this.purgeAbandonedLoadingImports();
    const failed = await this.prisma.nutritionImport.findMany({
      where: {
        source: 'USDA_FDC',
        translationStatus: 'FAILED',
        keepStaging: false,
        stagingPurgedAt: null,
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of failed) {
      const purged = await this.purgeImport(row.id);
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows left by failed USDA import ${row.id}.`,
      );
    }
  }

  private async purgeAbandonedLoadingImports(): Promise<void> {
    const loading = await this.prisma.nutritionImport.findMany({
      where: {
        source: 'USDA_FDC',
        translationStatus: 'LOADING',
        stagingPurgedAt: null,
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of loading) {
      const cleaned = await tryWithUsdaStagingLoadLock(row.id, async () => {
        const current = await this.prisma.nutritionImport.findUnique({
          where: { id: row.id },
        });
        if (
          current === null ||
          current.translationStatus !== 'LOADING' ||
          current.stagingPurgedAt !== null
        ) {
          return false;
        }
        const rowsDeleted = await deleteUsdaStagingRows(this.prisma, row.id);
        const purgedAt = new Date();
        await this.prisma.nutritionImport.update({
          where: { id: row.id },
          data: {
            translationStatus: 'FAILED',
            errorMessage:
              'USDA staging load was interrupted before it finished.',
            errorDetails:
              'USDA staging load was interrupted before it finished.',
            stagingPurgedAt: purgedAt,
            stagingRowCount: rowsDeleted,
          },
        });
        this.logger.log(
          `Purged ${rowsDeleted} staging rows from abandoned USDA import ${row.id}.`,
        );
        return true;
      });
      if (cleaned === undefined) {
        this.logger.log(
          `Skipped USDA import ${row.id} because its staging load is still running.`,
        );
      }
    }
  }

  private async purgeFailedImport(importId: string): Promise<void> {
    try {
      const purged = await this.purgeImport(importId);
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows for failed USDA import ${importId}.`,
      );
    } catch (cleanupError: unknown) {
      const message =
        cleanupError instanceof Error
          ? cleanupError.message
          : 'unknown cleanup error';
      this.logger.error(
        `Could not purge staging for failed USDA import ${importId}: ${message}`,
      );
    }
  }

  private async purgeImport(importId: string): Promise<UsdaPruneImportResult> {
    const id = readNutritionImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionImportNotFoundError(id);
    }
    if (existing.source !== 'USDA_FDC') {
      throw new NutritionIngestionError(
        `Nutrition import ${id} is ${existing.source}. This prune command deletes USDA staging rows.`,
      );
    }

    const rowsDeleted = await deleteUsdaStagingRows(this.prisma, id);
    if (existing.stagingPurgedAt !== null && rowsDeleted === 0) {
      this.logger.log(`Nutrition import ${id} staging was already purged.`);
      return {
        importId: id,
        source: 'USDA_FDC',
        datasetVersion: existing.datasetVersion,
        translationStatus: existing.translationStatus,
        stagingPurgedAt: existing.stagingPurgedAt.toISOString(),
        stagingRowCount: existing.stagingRowCount ?? 0,
        alreadyPurged: true,
        rowsDeleted: 0,
      };
    }
    const stagingRowCount = (existing.stagingRowCount ?? 0) + rowsDeleted;
    const purgedAt = new Date();
    const saved = await this.prisma.nutritionImport.update({
      where: { id },
      data: {
        stagingPurgedAt: purgedAt,
        stagingRowCount,
      },
    });
    const purged = {
      rowsDeleted,
      stagingPurgedAt: saved.stagingPurgedAt ?? purgedAt,
      stagingRowCount,
      datasetVersion: saved.datasetVersion,
      translationStatus: saved.translationStatus,
      alreadyPurged: false,
    };
    if (purged.alreadyPurged) {
      this.logger.log(`Nutrition import ${id} staging was already purged.`);
    } else {
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows for nutrition import ${id}.`,
      );
    }
    return {
      importId: id,
      source: 'USDA_FDC',
      datasetVersion: purged.datasetVersion,
      translationStatus: purged.translationStatus,
      stagingPurgedAt: purged.stagingPurgedAt.toISOString(),
      stagingRowCount: purged.stagingRowCount,
      alreadyPurged: purged.alreadyPurged,
      rowsDeleted: purged.rowsDeleted,
    };
  }

  private async report(
    progress: UsdaImportProgress,
    hooks: ImportHooks,
  ): Promise<void> {
    this.logger.log(progress.stageLabel);
    await hooks.onProgress?.(progress);
  }
}

function importProgress(input: {
  phase: UsdaImportPhase;
  datasetIndex: number;
  datasetCount: number;
  importId: string | null;
}): UsdaImportProgress {
  const stage = importPhaseProgress(input.phase);
  return {
    phase: input.phase,
    message: stage.stageLabel,
    datasetIndex: input.datasetIndex,
    datasetCount: input.datasetCount,
    importId: input.importId,
    progressPercent: stage.progressPercent,
    stageLabel: stage.stageLabel,
  };
}

function importRoot(request: UsdaBulkImportRequest): string | null {
  if (request.managedRoot !== undefined && request.managedRoot.trim() !== '') {
    return request.managedRoot;
  }
  return readUsdaImportRoot();
}

function versionForDataset(
  datasetVersion: string,
  directory: string,
  total: number,
): string {
  if (total <= 1) {
    return datasetVersion;
  }
  return readUsdaDatasetVersion(`${datasetVersion} (${basename(directory)})`);
}
