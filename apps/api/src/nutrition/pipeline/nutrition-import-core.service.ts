import { Injectable, Logger } from '@nestjs/common';
import { basename } from 'node:path';
import type { NutritionImportSource } from '@vita/types';
import type { NutritionImport } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { hasControlCharacter } from '../../repository/plain-text.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import {
  catalogFoodGroups,
  writeCatalogFoodGroup,
  writeCatalogNutrientDefinitions,
} from '../nutrition-write.js';
import {
  tryWithNutritionStagingLoadLock,
  withNutritionImportRunLock,
  withNutritionStagingLoadLock,
} from './nutrition-import-lock.js';
import {
  importPhaseProgress,
  type NutritionImportProgressPhase,
} from './nutrition-import-progress.js';
import type {
  NutritionSourceAdapter,
  NutritionSourceOptions,
} from './nutrition-source-adapter.js';
import { isSkippedDataset } from './nutrition-source-adapter.js';
import { NutritionSourceRegistry } from './nutrition-source-registry.js';

const VERSION_MAX = 200;
const TRANSLATION_TIMEOUT_MS = 120_000;
const IMPORT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NutritionImportRecord {
  id: string;
  source: NutritionImportSource;
  datasetVersion: string;
  loadedAt: Date;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  translatedAt: Date | null;
  errorMessage: string | null;
  errorDetails: string | null;
  stagingPurgedAt: Date | null;
  foodCount: number | null;
  nutrientCount: number | null;
  portionCount: number | null;
  stagingRowCount: number | null;
}

export interface NutritionTranslationResult {
  import: NutritionImportRecord;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
}

export interface NutritionImportRequest {
  source: NutritionImportSource;
  path: string;
  datasetVersion: string;
  keepStaging: boolean;
  options?: NutritionSourceOptions;
}

export interface NutritionImportProgress {
  phase: NutritionImportProgressPhase;
  message: string;
  datasetIndex: number;
  datasetCount: number;
  importId: string | null;
  progressPercent: number;
  stageLabel: string;
}

export interface NutritionDatasetImportResult {
  directory: string;
  importId: string;
  datasetVersion: string;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
  stagingPurgedAt: string | null;
  stagingRowCount: number | null;
  keepStaging: boolean;
  meta: Readonly<Record<string, string | number | boolean | null>>;
}

export interface NutritionSkippedDirectory {
  directory: string;
  reason: string;
}

export interface NutritionBulkImportResult {
  datasets: NutritionDatasetImportResult[];
  skippedDirectories: NutritionSkippedDirectory[];
}

export interface NutritionPruneImportResult {
  importId: string;
  source: NutritionImportSource;
  datasetVersion: string;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  stagingPurgedAt: string;
  stagingRowCount: number;
  alreadyPurged: boolean;
  rowsDeleted: number;
}

export interface NutritionPruneResult {
  imports: NutritionPruneImportResult[];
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
  onProgress?: (progress: NutritionImportProgress) => void | Promise<void>;
}

/**
 * Source-agnostic nutrition import lifecycle.
 * Staging, file layout, and translation stay on the source adapter.
 * Catalog writes use grouped short transactions for every source.
 */
@Injectable()
export class NutritionImportCoreService {
  private readonly logger = new Logger(NutritionImportCoreService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: NutritionSourceRegistry,
  ) {}

  adapter(source: string): NutritionSourceAdapter {
    return this.registry.get(source);
  }

  registeredSources(): NutritionImportSource[] {
    return this.registry.sources();
  }

  async getImport(importId: string): Promise<NutritionImportRecord> {
    const id = readNutritionImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionIngestionError(
        `Nutrition import ${id} was not found.`,
      );
    }
    return toImportRecord(existing);
  }

  async loadStaging(input: {
    source: NutritionImportSource;
    datasetVersion: string;
    files: unknown;
    keepStaging?: boolean;
  }): Promise<NutritionImportRecord> {
    return withNutritionImportRunLock(() => this.loadStagingUnlocked(input));
  }

  async translateImport(
    importId: string,
    options: NutritionSourceOptions = {},
  ): Promise<NutritionTranslationResult> {
    return withNutritionImportRunLock(() =>
      this.translateImportUnlocked(importId, options),
    );
  }

  async importFromPath(
    request: NutritionImportRequest,
    hooks: ImportHooks = {},
  ): Promise<NutritionBulkImportResult> {
    return withNutritionImportRunLock(() =>
      this.importFromPathUnlocked(request, hooks),
    );
  }

  async pruneStaging(input: {
    importId?: string;
    source?: NutritionImportSource;
  }): Promise<NutritionPruneResult> {
    return withNutritionImportRunLock(() => this.pruneStagingUnlocked(input));
  }

  private async loadStagingUnlocked(input: {
    source: NutritionImportSource;
    datasetVersion: string;
    files: unknown;
    keepStaging?: boolean;
  }): Promise<NutritionImportRecord> {
    const adapter = this.registry.get(input.source);
    const datasetVersion = readDatasetVersion(input.datasetVersion);
    const rows = adapter.parseFiles(input.files);
    const created = await this.prisma.nutritionImport.create({
      data: {
        source: adapter.importSource,
        datasetVersion,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
        keepStaging: input.keepStaging === true,
      },
    });
    try {
      return await withNutritionStagingLoadLock(created.id, async () => {
        const current = await this.prisma.nutritionImport.findUnique({
          where: { id: created.id },
        });
        if (current === null || current.translationStatus !== 'LOADING') {
          throw new NutritionIngestionError(
            `Nutrition import ${created.id} staging load was interrupted.`,
          );
        }
        await adapter.insertStaging(this.prisma, created.id, rows);
        const saved = await this.prisma.nutritionImport.update({
          where: { id: created.id },
          data: {
            translationStatus: 'LOADED',
            loadedAt: new Date(),
          },
        });
        return toImportRecord(saved);
      });
    } catch (error: unknown) {
      await discardIncompleteLoad(
        this.prisma,
        created.id,
        adapter.displayName,
        error,
      );
      throw error;
    }
  }

  /**
   * Translate an import that is already in staging.
   * A failed plan writes no catalog rows. Nutrient definitions are written
   * first. Foods are then written in bounded groups, each group in its own
   * transaction with that group's nutrients and portions. The import is
   * marked SUCCEEDED only after every group is written.
   */
  private async translateImportUnlocked(
    importId: string,
    options: NutritionSourceOptions,
  ): Promise<NutritionTranslationResult> {
    const id = readNutritionImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionIngestionError(
        `Nutrition import ${id} was not found.`,
      );
    }
    const adapter = this.registry.get(existing.source);
    if (existing.translationStatus === 'LOADING') {
      throw new NutritionIngestionError(
        `Nutrition import ${id} is still loading staging and cannot be translated.`,
      );
    }
    try {
      const staging = await adapter.readStaging(this.prisma, id);
      const plan = adapter.translate(staging, options);
      if (plan.source !== adapter.catalogSource) {
        throw new NutritionIngestionError(
          `${adapter.displayName} translation wrote catalog source ${plan.source}.`,
        );
      }
      const counts = countPlan(plan);
      const nutrientIds = await this.prisma.$transaction(
        async (tx) =>
          writeCatalogNutrientDefinitions(
            tx,
            adapter.catalogSource,
            plan.nutrients,
          ),
        { timeout: TRANSLATION_TIMEOUT_MS },
      );
      for (const foods of catalogFoodGroups(plan.foods)) {
        await this.prisma.$transaction(
          async (tx) => {
            await writeCatalogFoodGroup(
              tx,
              adapter.catalogSource,
              foods,
              nutrientIds,
            );
          },
          { timeout: TRANSLATION_TIMEOUT_MS },
        );
      }
      const saved = await this.prisma.nutritionImport.update({
        where: { id },
        data: {
          translationStatus: 'SUCCEEDED',
          translatedAt: new Date(),
          errorMessage: null,
          errorDetails: null,
          foodCount: counts.foodCount,
          nutrientCount: counts.nutrientCount,
          portionCount: counts.portionCount,
        },
      });
      return { import: toImportRecord(saved), ...counts };
    } catch (error: unknown) {
      await markFailed(this.prisma, id, adapter.displayName, error);
      throw error;
    }
  }

  private async importFromPathUnlocked(
    request: NutritionImportRequest,
    hooks: ImportHooks,
  ): Promise<NutritionBulkImportResult> {
    const adapter = this.registry.get(request.source);
    const datasetVersion = readDatasetVersion(request.datasetVersion);
    const keepStaging = request.keepStaging === true;
    const options = request.options ?? {};
    const directories = await adapter.discoverDirectories(request.path);
    await this.purgeLeftoverStaging(adapter);
    this.logger.log(
      `Found ${directories.length} ${adapter.displayName} dataset director${directories.length === 1 ? 'y' : 'ies'} in ${request.path}.`,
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

    const datasets: NutritionDatasetImportResult[] = [];
    const skippedDirectories: NutritionSkippedDirectory[] = [];
    for (const [index, directory] of directories.entries()) {
      const datasetIndex = index + 1;
      try {
        const imported = await this.importDirectory({
          adapter,
          directory,
          datasetVersion: versionForDataset(
            datasetVersion,
            directory,
            directories.length,
          ),
          keepStaging,
          options,
          datasetIndex,
          datasetCount: directories.length,
          hooks,
        });
        if (imported === null) {
          continue;
        }
        if ('skipped' in imported) {
          skippedDirectories.push({
            directory,
            reason: imported.reason,
          });
          this.logger.log(`Skipped ${directory}: ${imported.reason}`);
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
          error instanceof Error
            ? error.message
            : `${adapter.displayName} import failed.`;
        const detailed = message.includes(directory)
          ? message
          : `${adapter.displayName} import of ${directory} failed: ${message}`;
        this.logger.error(detailed);
        throw new NutritionIngestionError(detailed);
      }
    }

    this.logger.log(
      `${adapter.displayName} import finished: ${datasets.length} dataset${datasets.length === 1 ? '' : 's'}.`,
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

  private async importDirectory(input: {
    adapter: NutritionSourceAdapter;
    directory: string;
    datasetVersion: string;
    keepStaging: boolean;
    options: NutritionSourceOptions;
    datasetIndex: number;
    datasetCount: number;
    hooks: ImportHooks;
  }): Promise<
    NutritionDatasetImportResult | { skipped: true; reason: string }
  > {
    const files = await input.adapter.readFiles(input.directory);
    this.logger.log(
      `Read ${input.adapter.displayName} files from ${input.directory} (${input.datasetIndex} of ${input.datasetCount}).`,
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

    const prepared = input.adapter.prepareFiles(
      input.directory,
      files,
      input.options,
    );
    if (isSkippedDataset(prepared)) {
      return { skipped: true, reason: prepared.reason };
    }

    const staged = await this.loadStagingUnlocked({
      source: input.adapter.importSource,
      datasetVersion: input.datasetVersion,
      files: prepared.files,
      keepStaging: input.keepStaging,
    });
    this.logger.log(
      `Staged ${input.adapter.displayName} import ${staged.id} from ${input.directory}.`,
    );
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
      await this.report(
        importProgress({
          phase: 'translate',
          datasetIndex: input.datasetIndex,
          datasetCount: input.datasetCount,
          importId: staged.id,
        }),
        input.hooks,
      );
      const translated = await this.translateImportUnlocked(
        staged.id,
        input.options,
      );
      this.logger.log(
        `Translated ${input.adapter.displayName} import ${staged.id}: ${translated.foodCount} foods, ${translated.nutrientCount} nutrients, ${translated.portionCount} portions.`,
      );

      if (input.keepStaging) {
        this.logger.log(
          `Kept staging for ${input.adapter.displayName} import ${staged.id} because keepStaging is set.`,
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
          keepStaging: true,
          meta: prepared.meta ?? {},
        };
      }

      const purged = await this.purgeImportUnlocked(staged.id);
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows for ${input.adapter.displayName} import ${staged.id}.`,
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
        keepStaging: false,
        meta: prepared.meta ?? {},
      };
    } catch (error: unknown) {
      if (!input.keepStaging) {
        await this.purgeFailedImport(staged.id, input.adapter.displayName);
      } else {
        this.logger.log(
          `Kept staging for failed ${input.adapter.displayName} import ${staged.id} because keepStaging is set.`,
        );
      }
      throw error;
    }
  }

  private async pruneStagingUnlocked(input: {
    importId?: string;
    source?: NutritionImportSource;
  }): Promise<NutritionPruneResult> {
    if (input.importId !== undefined) {
      const one = await this.purgeImportUnlocked(input.importId, input.source);
      return {
        imports: [one],
        purgedImportCount: one.alreadyPurged ? 0 : 1,
        purgedRowCount: one.rowsDeleted,
      };
    }

    const pending = await this.prisma.nutritionImport.findMany({
      where: {
        stagingPurgedAt: null,
        ...(input.source === undefined ? {} : { source: input.source }),
      },
      select: { id: true, source: true },
      orderBy: { loadedAt: 'asc' },
    });
    const selected = pending.filter((row) =>
      input.source === undefined
        ? this.registry.has(row.source)
        : row.source === input.source,
    );
    if (selected.length === 0) {
      this.logger.log('No nutrition import staging was waiting to be purged.');
      return { imports: [], purgedImportCount: 0, purgedRowCount: 0 };
    }

    const imports: NutritionPruneImportResult[] = [];
    for (const row of selected) {
      imports.push(await this.purgeImportUnlocked(row.id, input.source));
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

  /**
   * Remove staging left by earlier failed imports of this source and by
   * LOADING rows whose process crashed. Staging kept with keepStaging stays
   * until a manual prune. A LOADING import that still holds its load lock
   * is left alone. Other sources' staging is not touched.
   */
  private async purgeLeftoverStaging(
    adapter: NutritionSourceAdapter,
  ): Promise<void> {
    await this.purgeAbandonedLoadingImports(adapter);
    const failed = await this.prisma.nutritionImport.findMany({
      where: {
        source: adapter.importSource,
        translationStatus: 'FAILED',
        keepStaging: false,
        stagingPurgedAt: null,
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of failed) {
      const purged = await this.purgeImportUnlocked(
        row.id,
        adapter.importSource,
      );
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows left by failed ${adapter.displayName} import ${row.id}.`,
      );
    }
  }

  private async purgeAbandonedLoadingImports(
    adapter: NutritionSourceAdapter,
  ): Promise<void> {
    const loading = await this.prisma.nutritionImport.findMany({
      where: {
        source: adapter.importSource,
        translationStatus: 'LOADING',
        stagingPurgedAt: null,
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of loading) {
      const cleaned = await tryWithNutritionStagingLoadLock(
        row.id,
        async () => {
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
          const rowsDeleted = await adapter.deleteStaging(this.prisma, row.id);
          const purgedAt = new Date();
          const interrupted = `${adapter.displayName} staging load was interrupted before it finished.`;
          await this.prisma.nutritionImport.update({
            where: { id: row.id },
            data: {
              translationStatus: 'FAILED',
              errorMessage: interrupted,
              errorDetails: interrupted,
              stagingPurgedAt: purgedAt,
              stagingRowCount: rowsDeleted,
            },
          });
          this.logger.log(
            `Purged ${rowsDeleted} staging rows from abandoned ${adapter.displayName} import ${row.id}.`,
          );
          return true;
        },
      );
      if (cleaned === undefined) {
        this.logger.log(
          `Skipped ${adapter.displayName} import ${row.id} because its staging load is still running.`,
        );
      }
    }
  }

  private async purgeFailedImport(
    importId: string,
    displayName: string,
  ): Promise<void> {
    try {
      const purged = await this.purgeImportUnlocked(importId);
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows for failed ${displayName} import ${importId}.`,
      );
    } catch (cleanupError: unknown) {
      const message =
        cleanupError instanceof Error
          ? cleanupError.message
          : 'unknown cleanup error';
      this.logger.error(
        `Could not purge staging for failed ${displayName} import ${importId}: ${message}`,
      );
    }
  }

  private async purgeImportUnlocked(
    importId: string,
    expectedSource?: NutritionImportSource,
  ): Promise<NutritionPruneImportResult> {
    const id = readNutritionImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionImportNotFoundError(id);
    }
    if (expectedSource !== undefined && existing.source !== expectedSource) {
      throw new NutritionIngestionError(
        `Nutrition import ${id} is ${existing.source}. This prune command deletes ${expectedSource} staging rows.`,
      );
    }
    const adapter = this.registry.get(existing.source);
    const rowsDeleted = await adapter.deleteStaging(this.prisma, id);
    if (existing.stagingPurgedAt !== null && rowsDeleted === 0) {
      this.logger.log(`Nutrition import ${id} staging was already purged.`);
      return {
        importId: id,
        source: existing.source,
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
    this.logger.log(
      `Purged ${rowsDeleted} staging rows for nutrition import ${id}.`,
    );
    return {
      importId: id,
      source: saved.source,
      datasetVersion: saved.datasetVersion,
      translationStatus: saved.translationStatus,
      stagingPurgedAt: (saved.stagingPurgedAt ?? purgedAt).toISOString(),
      stagingRowCount,
      alreadyPurged: false,
      rowsDeleted,
    };
  }

  private async report(
    progress: NutritionImportProgress,
    hooks: ImportHooks,
  ): Promise<void> {
    this.logger.log(progress.stageLabel);
    await hooks.onProgress?.(progress);
  }
}

export function readNutritionDatasetVersion(value: string): string {
  return readDatasetVersion(value);
}

export function readNutritionImportId(value: string): string {
  return readImportId(value);
}

function readDatasetVersion(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > VERSION_MAX ||
    hasControlCharacter(trimmed)
  ) {
    throw new NutritionIngestionError(
      'Dataset version must be 1 to 200 characters without control characters.',
    );
  }
  return trimmed;
}

function readImportId(value: string): string {
  if (!IMPORT_ID.test(value)) {
    throw new NutritionIngestionError('Nutrition import id must be a UUID.');
  }
  return value.toLowerCase();
}

function toImportRecord(row: NutritionImport): NutritionImportRecord {
  if (
    row.translationStatus !== 'LOADING' &&
    row.translationStatus !== 'LOADED' &&
    row.translationStatus !== 'SUCCEEDED' &&
    row.translationStatus !== 'FAILED'
  ) {
    throw new NutritionIngestionError(
      `Nutrition import ${row.id} has an unknown translation status.`,
    );
  }
  return {
    id: row.id,
    source: row.source,
    datasetVersion: row.datasetVersion,
    loadedAt: row.loadedAt,
    translationStatus: row.translationStatus,
    translatedAt: row.translatedAt,
    errorMessage: row.errorMessage,
    errorDetails: row.errorDetails,
    stagingPurgedAt: row.stagingPurgedAt,
    foodCount: row.foodCount,
    nutrientCount: row.nutrientCount,
    portionCount: row.portionCount,
    stagingRowCount: row.stagingRowCount,
  };
}

async function discardIncompleteLoad(
  prisma: PrismaService,
  importId: string,
  displayName: string,
  error: unknown,
): Promise<void> {
  const message =
    error instanceof Error
      ? error.message
      : `${displayName} staging load failed.`;
  try {
    await prisma.nutritionImport.delete({ where: { id: importId } });
  } catch (cleanupError: unknown) {
    const cleanupMessage =
      cleanupError instanceof Error ? cleanupError.message : 'unknown error';
    throw new NutritionIngestionError(
      `${message} The incomplete staging load could not be removed: ${cleanupMessage}`,
    );
  }
}

async function markFailed(
  prisma: PrismaService,
  importId: string,
  displayName: string,
  error: unknown,
): Promise<void> {
  const message =
    error instanceof Error
      ? error.message
      : `${displayName} translation failed.`;
  try {
    await prisma.nutritionImport.update({
      where: { id: importId },
      data: {
        translationStatus: 'FAILED',
        errorMessage: message.slice(0, 4000),
        errorDetails: message.slice(0, 8000),
      },
    });
  } catch (updateError: unknown) {
    const updateMessage =
      updateError instanceof Error ? updateError.message : 'unknown error';
    throw new NutritionIngestionError(
      `${message} The import record could not be marked failed: ${updateMessage}`,
    );
  }
}

function countPlan(plan: {
  foods: readonly { portions: readonly unknown[] }[];
  nutrients: readonly unknown[];
}): {
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
} {
  return {
    foodCount: plan.foods.length,
    nutrientCount: plan.nutrients.length,
    portionCount: plan.foods.reduce(
      (total, food) => total + food.portions.length,
      0,
    ),
  };
}

function importProgress(input: {
  phase: NutritionImportProgressPhase;
  datasetIndex: number;
  datasetCount: number;
  importId: string | null;
}): NutritionImportProgress {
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

function versionForDataset(
  datasetVersion: string,
  directory: string,
  total: number,
): string {
  if (total <= 1) {
    return datasetVersion;
  }
  return readDatasetVersion(`${datasetVersion} (${basename(directory)})`);
}
