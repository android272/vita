import { Injectable, Logger } from '@nestjs/common';
import { parseNutritionImportReport } from '@vita/core';
import { basename } from 'node:path';
import type { NutritionImportReport, NutritionImportSource } from '@vita/types';
import { Prisma, type NutritionImport } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { hasControlCharacter } from '../../repository/plain-text.js';
import {
  NutritionImportRunError,
  NutritionIngestionError,
} from '../nutrition-ingestion.error.js';
import type { CatalogImportFoodSource } from '../catalog-plan.js';
import {
  catalogFoodGroups,
  CATALOG_FOOD_GROUP,
  writeCatalogFoodGroup,
  writeCatalogNutrientDefinitions,
} from '../nutrition-write.js';
import type { PlannedNutrient } from '../catalog-plan.js';
import {
  checkpointWriteData,
  emptyCheckpointCounts,
  fingerprintInputFiles,
  fingerprintsMatch,
  listAdapterInputFiles,
  missingFingerprintNames,
  optionsMatch,
  readCheckpointCounts,
  readCheckpointFiles,
  readCheckpointOptions,
  type NutritionImportCheckpointCounts,
  type NutritionImportCheckpointPhase,
  type NutritionImportFileFingerprint,
} from './nutrition-import-checkpoint.js';
import {
  tryWithNutritionImportRunLock,
  tryWithNutritionStagingLoadLock,
  withNutritionImportRunLock,
  withNutritionStagingLoadLock,
} from './nutrition-import-lock.js';
import {
  formatNutritionProgressCounters,
  importPhaseProgress,
  importPhaseProgressWithCounters,
  type NutritionImportProgressPhase,
} from './nutrition-import-progress.js';
import {
  NutritionImportReportBuilder,
  incompleteReportFrom,
} from './nutrition-import-report.js';
import type {
  NutritionSourceAdapter,
  NutritionSourceOptions,
  NutritionStreamCounters,
} from './nutrition-source-adapter.js';
import {
  adapterUsesStreaming,
  isSkippedDataset,
} from './nutrition-source-adapter.js';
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
  report: NutritionImportReport | null;
  resumable: boolean;
  checkpointPhase: string | null;
  checkpointOrdinal: number | null;
  resumeExpiresAt: Date | null;
}

export interface NutritionTranslationResult {
  import: NutritionImportRecord;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
}

export interface NutritionAcquireDurations {
  downloadingMs?: number | null;
  extractingMs?: number | null;
}

export interface NutritionImportRequest {
  source: NutritionImportSource;
  path: string;
  datasetVersion: string;
  keepStaging: boolean;
  options?: NutritionSourceOptions;
  acquireDurations?: NutritionAcquireDurations;
}

export interface NutritionImportResumeRequest {
  importId: string;
  path: string;
  source?: NutritionImportSource;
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
  processedRows?: number;
  processedBytes?: number;
  totalBytes?: number | null;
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
  report: NutritionImportReport | null;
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

interface ProgressState {
  lastPercent: number;
}

interface CheckpointSession {
  importId: string;
  files: NutritionImportFileFingerprint[];
  options: NutritionSourceOptions;
  skipFoods: number;
  counts: NutritionImportCheckpointCounts;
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
    private readonly linkedFoods?: {
      rebuildAfterImport: (
        source: string,
        options: { lockAlreadyHeld: boolean },
      ) => Promise<unknown>;
    },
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
    return withNutritionImportRunLock(async () => {
      try {
        const result = await this.translateImportUnlocked(importId, options);
        await this.rebuildLinkedFoodsAfterImport(result.import.source);
        return result;
      } catch (error: unknown) {
        const existing = await this.prisma.nutritionImport.findUnique({
          where: { id: readNutritionImportId(importId) },
          select: { source: true },
        });
        if (existing !== null) {
          await this.rebuildLinkedFoodsAfterImport(existing.source);
        }
        throw error;
      }
    });
  }

  async importFromPath(
    request: NutritionImportRequest,
    hooks: ImportHooks = {},
  ): Promise<NutritionBulkImportResult> {
    return withNutritionImportRunLock(async () => {
      try {
        const result = await this.importFromPathUnlocked(request, hooks);
        await this.rebuildLinkedFoodsAfterImport(request.source);
        return result;
      } catch (error: unknown) {
        await this.rebuildLinkedFoodsAfterImport(request.source);
        throw error;
      }
    });
  }

  async resumeFromPath(
    request: NutritionImportResumeRequest,
    hooks: ImportHooks = {},
  ): Promise<NutritionBulkImportResult> {
    return withNutritionImportRunLock(async () => {
      try {
        const result = await this.resumeFromPathUnlocked(request, hooks);
        const existing = await this.prisma.nutritionImport.findUnique({
          where: { id: readNutritionImportId(request.importId) },
          select: { source: true },
        });
        if (existing !== null) {
          await this.rebuildLinkedFoodsAfterImport(existing.source);
        }
        return result;
      } catch (error: unknown) {
        const existing = await this.prisma.nutritionImport.findUnique({
          where: { id: readNutritionImportId(request.importId) },
          select: { source: true },
        });
        if (existing !== null) {
          await this.rebuildLinkedFoodsAfterImport(existing.source);
        }
        throw error;
      }
    });
  }

  /**
   * Mark interrupted imports failed when their locks are free.
   * A run that still holds the shared import lock is left alone.
   */
  async recoverInterruptedImports(): Promise<void> {
    await tryWithNutritionImportRunLock(async () => {
      await this.recoverInterruptedImportsUnlocked();
    });
  }

  async resumeAcquireDatasetId(importId: string): Promise<string | null> {
    const id = readNutritionImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionImportNotFoundError(id);
    }
    const options = readCheckpointOptions(existing.checkpointOptions);
    return typeof options.acquireDatasetId === 'string' &&
      (options.acquireDatasetId === 'foundation' ||
        options.acquireDatasetId === 'sr_legacy')
      ? options.acquireDatasetId
      : null;
  }

  async pruneStaging(input: {
    importId?: string;
    source?: NutritionImportSource;
  }): Promise<NutritionPruneResult> {
    return withNutritionImportRunLock(() => this.pruneStagingUnlocked(input));
  }

  async saveAcquireDurations(
    importId: string,
    durations: NutritionAcquireDurations,
  ): Promise<NutritionImportReport | null> {
    const id = readNutritionImportId(importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionImportNotFoundError(id);
    }
    const builder = new NutritionImportReportBuilder();
    const stored = readStoredReport(existing.report);
    if (stored !== null) {
      builder.restore(stored);
    } else {
      builder.markIncomplete();
    }
    builder.setAcquireDurations(durations);
    const report = builder.snapshot();
    await saveReport(this.prisma, id, report);
    return report;
  }

  private async loadStagingUnlocked(
    input: {
      source: NutritionImportSource;
      datasetVersion: string;
      files: unknown;
      keepStaging?: boolean;
    },
    builder = new NutritionImportReportBuilder(),
    preserveReadCounts = false,
  ): Promise<NutritionImportRecord> {
    const adapter = this.registry.get(input.source);
    const datasetVersion = readDatasetVersion(input.datasetVersion);
    if (!preserveReadCounts) {
      builder.setReadCounts(adapter.countSourceRows(input.files));
    }
    const stagingStarted = Date.now();
    let rows: unknown;
    try {
      rows = adapter.parseFiles(input.files);
    } catch (error: unknown) {
      builder.setDuration('stagingMs', Date.now() - stagingStarted);
      throw error;
    }
    builder.setStagedCounts(adapter.countStagingRows(rows));
    const created = await this.prisma.nutritionImport.create({
      data: {
        source: adapter.importSource,
        datasetVersion,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
        keepStaging: input.keepStaging === true,
        report: asJson(builder.snapshot()),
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
        builder.setDuration('stagingMs', Date.now() - stagingStarted);
        const saved = await this.prisma.nutritionImport.update({
          where: { id: created.id },
          data: {
            translationStatus: 'LOADED',
            loadedAt: new Date(),
            report: asJson(builder.snapshot()),
          },
        });
        return toImportRecord(saved);
      });
    } catch (error: unknown) {
      builder.setDuration('stagingMs', Date.now() - stagingStarted);
      builder.markFailed('staging');
      const failure = adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      await failIncompleteLoad(
        this.prisma,
        created.id,
        adapter,
        error,
        builder.snapshot(),
        input.keepStaging === true,
      );
      throw wrapRunError(error, created.id, builder.snapshot());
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
    builder?: NutritionImportReportBuilder,
    checkpoint?: CheckpointSession,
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
    const report = builder ?? restoreBuilder(existing.report);
    const validateStarted = Date.now();
    try {
      if (
        adapter.importMode === 'relational' &&
        adapter.readStagingGroup !== undefined &&
        adapter.translateGroup !== undefined &&
        adapter.loadLookups !== undefined &&
        adapter.countStagingFoods !== undefined
      ) {
        return await this.translateRelationalUnlocked(
          id,
          adapter,
          options,
          undefined,
          report,
          checkpoint,
        );
      }
      const staging = await adapter.readStaging(this.prisma, id);
      if (builder === undefined) {
        report.setStagedCounts(adapter.countStagingRows(staging));
        report.setReadCounts(adapter.countStagingRows(staging));
      }
      report.applyInspection(adapter.inspectTranslation(staging, options));
      const plan = adapter.translate(staging, options);
      if (plan.source !== adapter.catalogSource) {
        throw new NutritionIngestionError(
          `${adapter.displayName} translation wrote catalog source ${plan.source}.`,
        );
      }
      report.setDuration('validatingMs', Date.now() - validateStarted);
      await saveReport(this.prisma, id, report.snapshot());

      const writeStarted = Date.now();
      await this.writePlan(adapter, plan, report, id, checkpoint);
      report.setDuration('writingMs', Date.now() - writeStarted);
      const counts = countPlan(plan);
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
          report: asJson(report.snapshot()),
        },
      });
      return { import: toImportRecord(saved), ...counts };
    } catch (error: unknown) {
      if (report.snapshot().durations.validatingMs === null) {
        report.setDuration('validatingMs', Date.now() - validateStarted);
        report.markFailed('validating');
      } else {
        report.markFailed('writing');
      }
      const failure = adapter.classifyFailure(error);
      if (failure !== null) {
        report.addFailure(failure);
      }
      await markFailed(
        this.prisma,
        id,
        adapter.displayName,
        error,
        report.snapshot(),
      );
      throw wrapRunError(error, id, report.snapshot());
    }
  }

  private async writePlan(
    adapter: NutritionSourceAdapter,
    plan: {
      nutrients: readonly PlannedNutrient[] | PlannedNutrient[];
      foods: Parameters<typeof catalogFoodGroups>[0];
    },
    report?: NutritionImportReportBuilder,
    importId?: string,
    checkpoint?: CheckpointSession,
  ): Promise<void> {
    const existingNutrientCodes =
      report === undefined
        ? new Set<string>()
        : await existingNutrientCodeSet(this.prisma, plan.nutrients);
    const nutrientIds = await this.prisma.$transaction(
      async (tx) =>
        writeCatalogNutrientDefinitions(tx, adapter.catalogSource, [
          ...plan.nutrients,
        ]),
      { timeout: TRANSLATION_TIMEOUT_MS },
    );
    if (report !== undefined) {
      for (const nutrient of plan.nutrients) {
        if (existingNutrientCodes.has(nutrient.code)) {
          report.addUpdated('nutrientDefinitions', 1);
        } else {
          report.addImported('nutrientDefinitions', 1);
        }
      }
      if (importId !== undefined) {
        await saveReport(this.prisma, importId, report.snapshot());
      }
    }
    const skipFoods = checkpoint?.skipFoods ?? 0;
    const remaining = plan.foods.slice(skipFoods);
    let written = skipFoods;
    for (const foods of catalogFoodGroups(remaining)) {
      const existingFoods =
        report === undefined
          ? new Set<string>()
          : await existingFoodSourceIds(
              this.prisma,
              adapter.catalogSource,
              foods.map((food) => food.sourceId),
            );
      written += foods.length;
      if (checkpoint !== undefined) {
        checkpoint.counts = {
          foodCount: written,
          nutrientCount: plan.nutrients.length,
          portionCount:
            checkpoint.counts.portionCount +
            foods.reduce((total, food) => total + food.portions.length, 0),
          processedRows: written,
        };
      }
      await this.prisma.$transaction(
        async (tx) => {
          await writeCatalogFoodGroup(
            tx,
            adapter.catalogSource,
            foods,
            nutrientIds,
          );
          if (report !== undefined) {
            for (const food of foods) {
              const updated = existingFoods.has(food.sourceId);
              if (updated) {
                report.addUpdated('foods', 1);
                report.addUpdated('foodNutrients', food.nutrients.length);
                report.addUpdated('portions', food.portions.length);
              } else {
                report.addImported('foods', 1);
                report.addImported('foodNutrients', food.nutrients.length);
                report.addImported('portions', food.portions.length);
              }
            }
          }
          if (importId !== undefined) {
            await tx.nutritionImport.update({
              where: { id: importId },
              data: {
                ...(report === undefined
                  ? {}
                  : { report: asJson(report.snapshot()) }),
                ...(checkpoint === undefined
                  ? {}
                  : checkpointWriteData({
                      phase: 'writing',
                      file: null,
                      ordinal: written,
                      counts: checkpoint.counts,
                      options: checkpoint.options,
                      files: checkpoint.files,
                    })),
              },
            });
          }
        },
        { timeout: TRANSLATION_TIMEOUT_MS },
      );
    }
  }

  /**
   * Relational sources validate every group before any catalog write, then
   * write nutrient definitions and bounded food groups.
   */
  private async translateRelationalUnlocked(
    importId: string,
    adapter: NutritionSourceAdapter,
    options: NutritionSourceOptions,
    progress?: {
      datasetIndex: number;
      datasetCount: number;
      hooks: ImportHooks;
      state: ProgressState;
    },
    report?: NutritionImportReportBuilder,
    checkpoint?: CheckpointSession,
  ): Promise<NutritionTranslationResult> {
    const builder = report ?? new NutritionImportReportBuilder();
    const validateStarted = Date.now();
    if (adapter.validateStaging !== undefined) {
      await adapter.validateStaging(this.prisma, importId, options);
    }
    const resumeWrite = (checkpoint?.skipFoods ?? 0) > 0;
    if (adapter.inspectStoredStaging !== undefined && !resumeWrite) {
      builder.applyInspection(
        await adapter.inspectStoredStaging(this.prisma, importId, options),
      );
    }
    const lookups = await adapter.loadLookups!(this.prisma, importId);
    const foodCountTotal = await adapter.countStagingFoods!(
      this.prisma,
      importId,
    );
    const nutrientPlans = new Map<string, PlannedNutrient>();
    let validatedFoods = 0;
    let portionCount = 0;
    for (
      let offset = 0;
      offset < foodCountTotal;
      offset += CATALOG_FOOD_GROUP
    ) {
      const group = await adapter.readStagingGroup!(
        this.prisma,
        importId,
        offset,
        CATALOG_FOOD_GROUP,
      );
      const plan = adapter.translateGroup!(
        group,
        lookups,
        options,
        nutrientPlans,
      );
      if (plan.source !== adapter.catalogSource) {
        throw new NutritionIngestionError(
          `${adapter.displayName} translation wrote catalog source ${plan.source}.`,
        );
      }
      validatedFoods += plan.foods.length;
      portionCount += plan.foods.reduce(
        (total, food) => total + food.portions.length,
        0,
      );
    }
    const nutrients = adapter.finishNutrients?.(nutrientPlans) ?? [
      ...nutrientPlans.values(),
    ];
    builder.setDuration('validatingMs', Date.now() - validateStarted);
    await saveReport(this.prisma, importId, builder.snapshot());

    const writeStarted = Date.now();
    const existingNutrientCodes = await existingNutrientCodeSet(
      this.prisma,
      nutrients,
    );
    const nutrientIds = await this.prisma.$transaction(
      async (tx) =>
        writeCatalogNutrientDefinitions(tx, adapter.catalogSource, nutrients),
      { timeout: TRANSLATION_TIMEOUT_MS },
    );
    for (const nutrient of nutrients) {
      if (existingNutrientCodes.has(nutrient.code)) {
        builder.addUpdated('nutrientDefinitions', 1);
      } else {
        builder.addImported('nutrientDefinitions', 1);
      }
    }
    await saveReport(this.prisma, importId, builder.snapshot());

    const writePlans = new Map<string, PlannedNutrient>();
    let writtenFoods = checkpoint?.skipFoods ?? 0;
    for (
      let offset = writtenFoods;
      offset < foodCountTotal;
      offset += CATALOG_FOOD_GROUP
    ) {
      const group = await adapter.readStagingGroup!(
        this.prisma,
        importId,
        offset,
        CATALOG_FOOD_GROUP,
      );
      const plan = adapter.translateGroup!(group, lookups, options, writePlans);
      for (const foods of catalogFoodGroups(plan.foods)) {
        const existingFoods = await existingFoodSourceIds(
          this.prisma,
          adapter.catalogSource,
          foods.map((food) => food.sourceId),
        );
        writtenFoods += foods.length;
        const counts: NutritionImportCheckpointCounts = {
          foodCount: writtenFoods,
          nutrientCount: nutrients.length,
          portionCount:
            (checkpoint?.counts.portionCount ?? 0) +
            foods.reduce((total, food) => total + food.portions.length, 0),
          processedRows: writtenFoods,
        };
        if (checkpoint !== undefined) {
          checkpoint.counts = counts;
        }
        await this.prisma.$transaction(
          async (tx) => {
            await writeCatalogFoodGroup(
              tx,
              adapter.catalogSource,
              foods,
              nutrientIds,
            );
            for (const food of foods) {
              const updated = existingFoods.has(food.sourceId);
              if (updated) {
                builder.addUpdated('foods', 1);
                builder.addUpdated('foodNutrients', food.nutrients.length);
                builder.addUpdated('portions', food.portions.length);
              } else {
                builder.addImported('foods', 1);
                builder.addImported('foodNutrients', food.nutrients.length);
                builder.addImported('portions', food.portions.length);
              }
            }
            await tx.nutritionImport.update({
              where: { id: importId },
              data: {
                report: asJson(builder.snapshot()),
                ...(checkpoint === undefined
                  ? {}
                  : checkpointWriteData({
                      phase: 'writing',
                      file: null,
                      ordinal: writtenFoods,
                      counts,
                      options: checkpoint.options,
                      files: checkpoint.files,
                    })),
              },
            });
          },
          { timeout: TRANSLATION_TIMEOUT_MS },
        );
      }
      if (progress !== undefined) {
        await this.report(
          importProgress({
            phase: 'translate',
            datasetIndex: progress.datasetIndex,
            datasetCount: progress.datasetCount,
            importId,
            counters: {
              processedRows: writtenFoods,
              processedBytes: 0,
              totalBytes: null,
            },
            previousPercent: progress.state.lastPercent,
          }),
          progress.hooks,
          progress.state,
        );
      }
    }
    builder.setDuration('writingMs', Date.now() - writeStarted);

    const saved = await this.prisma.nutritionImport.update({
      where: { id: importId },
      data: {
        translationStatus: 'SUCCEEDED',
        translatedAt: new Date(),
        errorMessage: null,
        errorDetails: null,
        foodCount: validatedFoods,
        nutrientCount: nutrients.length,
        portionCount,
        report: asJson(builder.snapshot()),
      },
    });
    return {
      import: toImportRecord(saved),
      foodCount: validatedFoods,
      nutrientCount: nutrients.length,
      portionCount,
    };
  }

  private async importFromPathUnlocked(
    request: NutritionImportRequest,
    hooks: ImportHooks,
  ): Promise<NutritionBulkImportResult> {
    const adapter = this.registry.get(request.source);
    const datasetVersion = readDatasetVersion(request.datasetVersion);
    const keepStaging = request.keepStaging === true;
    const options = {
      ...(request.options ?? {}),
      keepStaging,
    };
    const directories = await adapter.discoverDirectories(request.path);
    await this.recoverInterruptedImportsUnlocked();
    await this.supersedeOlderImports(adapter.importSource);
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
    const progressState: ProgressState = { lastPercent: 0 };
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
          acquireDurations: request.acquireDurations,
          progressState,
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
        if (error instanceof NutritionImportRunError) {
          throw new NutritionImportRunError(
            detailed,
            error.importId,
            error.report,
          );
        }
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
    acquireDurations?: NutritionAcquireDurations;
    progressState: ProgressState;
    resumeImportId?: string;
  }): Promise<
    NutritionDatasetImportResult | { skipped: true; reason: string }
  > {
    if (adapterUsesStreaming(input.adapter)) {
      return this.importStreamingDirectory(input);
    }
    const builder = new NutritionImportReportBuilder();
    if (input.acquireDurations !== undefined) {
      builder.setAcquireDurations(input.acquireDurations);
    }
    const readStarted = Date.now();
    let files: unknown;
    try {
      files = await input.adapter.readFiles(input.directory);
    } catch (error: unknown) {
      builder.setDuration('readingMs', Date.now() - readStarted);
      builder.markFailed('reading');
      const failed = await this.recordFailedImportBeforeLoad(
        input,
        builder,
        error,
      );
      throw wrapRunError(error, failed.id, failed.report);
    }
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
      input.progressState,
    );

    let prepared;
    try {
      prepared = input.adapter.prepareFiles(
        input.directory,
        files,
        input.options,
      );
    } catch (error: unknown) {
      builder.setDuration('readingMs', Date.now() - readStarted);
      builder.setReadCounts(input.adapter.countSourceRows(files));
      builder.markFailed('reading');
      const failure = input.adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      const failed = await this.recordFailedImportBeforeLoad(
        input,
        builder,
        error,
      );
      throw wrapRunError(error, failed.id, failed.report);
    }
    builder.setDuration('readingMs', Date.now() - readStarted);
    if (isSkippedDataset(prepared)) {
      return { skipped: true, reason: prepared.reason };
    }
    builder.setReadCounts(input.adapter.countSourceRows(files));
    builder.applyInspection(
      input.adapter.inspectPrepared(files, prepared.files, input.options),
    );
    const fingerprints = await this.fingerprintDirectory(
      input.adapter,
      input.directory,
      input.options,
    );

    let staged;
    try {
      staged = await this.loadStagingUnlocked(
        {
          source: input.adapter.importSource,
          datasetVersion: input.datasetVersion,
          files: prepared.files,
          keepStaging: input.keepStaging,
        },
        builder,
        true,
      );
    } catch (error: unknown) {
      if (error instanceof NutritionImportRunError && error.importId !== null) {
        await this.saveCheckpoint(error.importId, {
          phase: 'staging',
          file: null,
          ordinal: 0,
          counts: emptyCheckpointCounts(),
          options: input.options,
          files: fingerprints,
        });
        throw error;
      }
      builder.markFailed('staging');
      const failure = input.adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      const failed = await this.recordFailedImportBeforeLoad(
        input,
        builder,
        error,
      );
      throw wrapRunError(error, failed.id, failed.report);
    }
    this.logger.log(
      `Staged ${input.adapter.displayName} import ${staged.id} from ${input.directory}.`,
    );
    await this.saveCheckpoint(staged.id, {
      phase: 'writing',
      file: null,
      ordinal: 0,
      counts: emptyCheckpointCounts(),
      options: input.options,
      files: fingerprints,
    });
    await this.report(
      importProgress({
        phase: 'stage',
        datasetIndex: input.datasetIndex,
        datasetCount: input.datasetCount,
        importId: staged.id,
      }),
      input.hooks,
      input.progressState,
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
        input.progressState,
      );
      const translated = await this.translateImportUnlocked(
        staged.id,
        input.options,
        builder,
        {
          importId: staged.id,
          files: fingerprints,
          options: input.options,
          skipFoods: 0,
          counts: emptyCheckpointCounts(),
        },
      );
      this.logger.log(
        `Translated ${input.adapter.displayName} import ${staged.id}: ${translated.foodCount} foods, ${translated.nutrientCount} nutrients, ${translated.portionCount} portions.`,
      );

      if (input.keepStaging) {
        this.logger.log(
          `Kept staging for ${input.adapter.displayName} import ${staged.id} because keepStaging is set.`,
        );
        builder.setDuration('purgingMs', 0);
        builder.markComplete();
        await saveReport(this.prisma, staged.id, builder.snapshot());
        await this.report(
          importProgress({
            phase: 'purge',
            datasetIndex: input.datasetIndex,
            datasetCount: input.datasetCount,
            importId: staged.id,
          }),
          input.hooks,
          input.progressState,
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
          report: builder.snapshot(),
          meta: prepared.meta ?? {},
        };
      }

      const purgeStarted = Date.now();
      const purged = await this.purgeImportUnlocked(staged.id);
      builder.setDuration('purgingMs', Date.now() - purgeStarted);
      builder.markComplete();
      await saveReport(this.prisma, staged.id, builder.snapshot());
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
        input.progressState,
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
        report: builder.snapshot(),
        meta: prepared.meta ?? {},
      };
    } catch (error: unknown) {
      if (!input.keepStaging) {
        const purgeStarted = Date.now();
        await this.purgeFailedImport(staged.id, input.adapter.displayName);
        builder.setDuration('purgingMs', Date.now() - purgeStarted);
      } else {
        this.logger.log(
          `Kept staging for failed ${input.adapter.displayName} import ${staged.id} because keepStaging is set.`,
        );
      }
      const stored = await this.prisma.nutritionImport.findUnique({
        where: { id: staged.id },
      });
      const report =
        stored === null
          ? builder.snapshot()
          : (readStoredReport(stored.report) ?? builder.snapshot());
      if (stored !== null) {
        builder.restore(report);
        if (!input.keepStaging) {
          builder.setDuration(
            'purgingMs',
            builder.snapshot().durations.purgingMs ?? 0,
          );
        }
        builder.markFailed(report.failedPhase ?? 'writing');
        await saveReport(this.prisma, staged.id, builder.snapshot());
      }
      throw wrapRunError(error, staged.id, builder.snapshot());
    }
  }

  private async recordFailedImportBeforeLoad(
    input: {
      adapter: NutritionSourceAdapter;
      datasetVersion: string;
      keepStaging: boolean;
    },
    builder: NutritionImportReportBuilder,
    error: unknown,
  ): Promise<{ id: string; report: NutritionImportReport }> {
    const message =
      error instanceof Error
        ? error.message
        : `${input.adapter.displayName} import failed.`;
    const report = builder.snapshot();
    const created = await this.prisma.nutritionImport.create({
      data: {
        source: input.adapter.importSource,
        datasetVersion: input.datasetVersion,
        loadedAt: new Date(),
        translationStatus: 'FAILED',
        errorMessage: message.slice(0, 4000),
        errorDetails: message.slice(0, 8000),
        keepStaging: input.keepStaging,
        stagingPurgedAt: new Date(),
        stagingRowCount: 0,
        report: asJson(report),
      },
    });
    return { id: created.id, report };
  }

  private async importStreamingDirectory(input: {
    adapter: NutritionSourceAdapter;
    directory: string;
    datasetVersion: string;
    keepStaging: boolean;
    options: NutritionSourceOptions;
    datasetIndex: number;
    datasetCount: number;
    hooks: ImportHooks;
    acquireDurations?: NutritionAcquireDurations;
    progressState: ProgressState;
    resumeImportId?: string;
  }): Promise<
    NutritionDatasetImportResult | { skipped: true; reason: string }
  > {
    const builder = new NutritionImportReportBuilder();
    if (input.acquireDurations !== undefined) {
      builder.setAcquireDurations(input.acquireDurations);
    }
    const readStarted = Date.now();
    let inspected;
    try {
      inspected =
        input.adapter.inspectDirectory === undefined
          ? { files: { directory: input.directory } }
          : await input.adapter.inspectDirectory(
              input.directory,
              input.options,
            );
      if (input.adapter.countDirectoryRows !== undefined) {
        builder.setReadCounts(
          await input.adapter.countDirectoryRows(input.directory),
        );
      }
    } catch (error: unknown) {
      builder.setDuration('readingMs', Date.now() - readStarted);
      builder.markFailed('reading');
      const failure = input.adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      const failed = await this.recordFailedImportBeforeLoad(
        input,
        builder,
        error,
      );
      throw wrapRunError(error, failed.id, failed.report);
    }
    builder.setDuration('readingMs', Date.now() - readStarted);
    if (isSkippedDataset(inspected)) {
      return { skipped: true, reason: inspected.reason };
    }
    const fingerprints = await this.fingerprintDirectory(
      input.adapter,
      input.directory,
      input.options,
    );
    await this.report(
      importProgress({
        phase: 'read',
        datasetIndex: input.datasetIndex,
        datasetCount: input.datasetCount,
        importId: null,
        previousPercent: input.progressState.lastPercent,
      }),
      input.hooks,
      input.progressState,
    );

    if (input.adapter.importMode === 'independent') {
      return this.importIndependentDirectory(
        input,
        inspected.meta ?? {},
        builder,
        fingerprints,
      );
    }
    if (input.adapter.stageFromDirectory === undefined) {
      throw new NutritionIngestionError(
        `${input.adapter.displayName} cannot stream this dataset.`,
      );
    }

    const created = await this.prisma.nutritionImport.create({
      data: {
        source: input.adapter.importSource,
        datasetVersion: input.datasetVersion,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
        keepStaging: input.keepStaging,
        report: asJson(builder.snapshot()),
        ...checkpointWriteData({
          phase: 'staging',
          file: null,
          ordinal: 0,
          counts: emptyCheckpointCounts(),
          options: input.options,
          files: fingerprints,
        }),
      },
    });
    const stagingStarted = Date.now();
    try {
      await withNutritionStagingLoadLock(created.id, async () => {
        const staged = await input.adapter.stageFromDirectory!(
          this.prisma,
          created.id,
          input.directory,
          input.options,
          {
            onProgress: async (counters) => {
              await this.report(
                importProgress({
                  phase: 'stage',
                  datasetIndex: input.datasetIndex,
                  datasetCount: input.datasetCount,
                  importId: created.id,
                  counters,
                  previousPercent: input.progressState.lastPercent,
                }),
                input.hooks,
                input.progressState,
              );
            },
          },
        );
        if ('inspection' in staged) {
          builder.applyInspection(staged.inspection);
        }
        if (input.adapter.countStoredStagingRows !== undefined) {
          builder.setStagedCounts(
            await input.adapter.countStoredStagingRows(this.prisma, created.id),
          );
        }
        builder.setDuration('stagingMs', Date.now() - stagingStarted);
        await this.prisma.nutritionImport.update({
          where: { id: created.id },
          data: {
            translationStatus: 'LOADED',
            loadedAt: new Date(),
            report: asJson(builder.snapshot()),
          },
        });
      });
    } catch (error: unknown) {
      builder.setDuration('stagingMs', Date.now() - stagingStarted);
      builder.markFailed('staging');
      const failure = input.adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      if (input.adapter.countStoredStagingRows !== undefined) {
        builder.setStagedCounts(
          await input.adapter.countStoredStagingRows(this.prisma, created.id),
        );
      }
      await failIncompleteLoad(
        this.prisma,
        created.id,
        input.adapter,
        error,
        builder.snapshot(),
        input.keepStaging,
      );
      await this.saveCheckpoint(created.id, {
        phase: 'staging',
        file: null,
        ordinal: 0,
        counts: emptyCheckpointCounts(),
        options: input.options,
        files: fingerprints,
      });
      throw wrapRunError(error, created.id, builder.snapshot());
    }

    this.logger.log(
      `Staged ${input.adapter.displayName} import ${created.id} from ${input.directory}.`,
    );
    await this.saveCheckpoint(created.id, {
      phase: 'writing',
      file: null,
      ordinal: 0,
      counts: emptyCheckpointCounts(),
      options: input.options,
      files: fingerprints,
    });
    try {
      await this.report(
        importProgress({
          phase: 'translate',
          datasetIndex: input.datasetIndex,
          datasetCount: input.datasetCount,
          importId: created.id,
          previousPercent: input.progressState.lastPercent,
        }),
        input.hooks,
        input.progressState,
      );
      const translated = await this.translateRelationalUnlocked(
        created.id,
        input.adapter,
        input.options,
        {
          datasetIndex: input.datasetIndex,
          datasetCount: input.datasetCount,
          hooks: input.hooks,
          state: input.progressState,
        },
        builder,
        {
          importId: created.id,
          files: fingerprints,
          options: input.options,
          skipFoods: 0,
          counts: emptyCheckpointCounts(),
        },
      );
      return await this.finishDirectoryImport(
        input,
        created.id,
        translated,
        inspected.meta ?? {},
        builder,
      );
    } catch (error: unknown) {
      const failure = input.adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      if (builder.snapshot().durations.validatingMs === null) {
        builder.markFailed('validating');
      } else {
        builder.markFailed('writing');
      }
      await markFailed(
        this.prisma,
        created.id,
        input.adapter.displayName,
        error,
        builder.snapshot(),
      );
      if (!input.keepStaging) {
        const purgeStarted = Date.now();
        await this.purgeFailedImport(created.id, input.adapter.displayName);
        builder.setDuration('purgingMs', Date.now() - purgeStarted);
      }
      await saveReport(this.prisma, created.id, builder.snapshot());
      throw wrapRunError(error, created.id, builder.snapshot());
    }
  }

  private async importIndependentDirectory(
    input: {
      adapter: NutritionSourceAdapter;
      directory: string;
      datasetVersion: string;
      keepStaging: boolean;
      options: NutritionSourceOptions;
      datasetIndex: number;
      datasetCount: number;
      hooks: ImportHooks;
      progressState: ProgressState;
      resumeImportId?: string;
    },
    meta: Readonly<Record<string, string | number | boolean | null>>,
    builder = new NutritionImportReportBuilder(),
    fingerprints: NutritionImportFileFingerprint[] = [],
    skipRows = 0,
  ): Promise<NutritionDatasetImportResult> {
    if (
      input.adapter.streamIndependentBatches === undefined ||
      input.adapter.stageIndependentBatch === undefined ||
      input.adapter.translateIndependentBatch === undefined
    ) {
      throw new NutritionIngestionError(
        `${input.adapter.displayName} cannot stream independent records.`,
      );
    }
    const created =
      input.resumeImportId === undefined
        ? await this.prisma.nutritionImport.create({
            data: {
              source: input.adapter.importSource,
              datasetVersion: input.datasetVersion,
              loadedAt: new Date(),
              translationStatus: 'LOADING',
              keepStaging: input.keepStaging,
              ...checkpointWriteData({
                phase: 'writing',
                file: null,
                ordinal: 0,
                counts: emptyCheckpointCounts(),
                options: input.options,
                files: fingerprints,
              }),
            },
          })
        : await this.prisma.nutritionImport.update({
            where: { id: input.resumeImportId },
            data: {
              translationStatus: 'LOADING',
              errorMessage: null,
              errorDetails: null,
            },
          });
    let foodCount = 0;
    let nutrientCount = 0;
    let portionCount = 0;
    if (skipRows > 0) {
      const stored = await this.prisma.nutritionImport.findUnique({
        where: { id: created.id },
      });
      const counts = readCheckpointCounts(stored?.checkpointCounts ?? null);
      foodCount = counts.foodCount;
      nutrientCount = counts.nutrientCount;
      portionCount = counts.portionCount;
    }
    const nutrientIds = new Map<string, string>();
    try {
      await withNutritionStagingLoadLock(created.id, async () => {
        for await (const batch of input.adapter.streamIndependentBatches!(
          input.directory,
          input.options,
        )) {
          if (batch.counters.processedRows <= skipRows) {
            continue;
          }
          await input.adapter.stageIndependentBatch!(
            this.prisma,
            created.id,
            batch,
          );
          const plan = input.adapter.translateIndependentBatch!(
            batch,
            input.options,
          );
          if (plan.source !== input.adapter.catalogSource) {
            throw new NutritionIngestionError(
              `${input.adapter.displayName} translation wrote catalog source ${plan.source}.`,
            );
          }
          const written = await this.prisma.$transaction(
            async (tx) =>
              writeCatalogNutrientDefinitions(
                tx,
                input.adapter.catalogSource,
                plan.nutrients,
              ),
            { timeout: TRANSLATION_TIMEOUT_MS },
          );
          for (const [code, id] of written) {
            nutrientIds.set(code, id);
          }
          for (const foods of catalogFoodGroups(plan.foods)) {
            foodCount += foods.length;
            portionCount += foods.reduce(
              (total, food) => total + food.portions.length,
              0,
            );
            nutrientCount = nutrientIds.size;
            await this.prisma.$transaction(
              async (tx) => {
                await writeCatalogFoodGroup(
                  tx,
                  input.adapter.catalogSource,
                  foods,
                  nutrientIds,
                );
                await tx.nutritionImport.update({
                  where: { id: created.id },
                  data: checkpointWriteData({
                    phase: 'writing',
                    file: null,
                    ordinal: batch.counters.processedRows,
                    counts: {
                      foodCount,
                      nutrientCount,
                      portionCount,
                      processedRows: batch.counters.processedRows,
                    },
                    options: input.options,
                    files: fingerprints,
                  }),
                });
              },
              { timeout: TRANSLATION_TIMEOUT_MS },
            );
          }
          nutrientCount = nutrientIds.size;
          if (!input.keepStaging) {
            await input.adapter.deleteIndependentBatch?.(
              this.prisma,
              created.id,
              batch,
            );
          }
          await this.report(
            importProgress({
              phase: 'translate',
              datasetIndex: input.datasetIndex,
              datasetCount: input.datasetCount,
              importId: created.id,
              counters: batch.counters,
              previousPercent: input.progressState.lastPercent,
            }),
            input.hooks,
            input.progressState,
          );
        }
        await this.prisma.nutritionImport.update({
          where: { id: created.id },
          data: { translationStatus: 'LOADED', loadedAt: new Date() },
        });
      });
      const translated = {
        import: toImportRecord(
          await this.prisma.nutritionImport.update({
            where: { id: created.id },
            data: {
              translationStatus: 'SUCCEEDED',
              translatedAt: new Date(),
              errorMessage: null,
              errorDetails: null,
              foodCount,
              nutrientCount,
              portionCount,
            },
          }),
        ),
        foodCount,
        nutrientCount,
        portionCount,
      };
      return await this.finishDirectoryImport(
        input,
        created.id,
        translated,
        meta,
        builder,
      );
    } catch (error: unknown) {
      const failure = input.adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      builder.markFailed('writing');
      await markFailed(
        this.prisma,
        created.id,
        input.adapter.displayName,
        error,
        builder.snapshot(),
      );
      if (!input.keepStaging) {
        await this.purgeFailedImport(created.id, input.adapter.displayName);
      }
      await saveReport(this.prisma, created.id, builder.snapshot());
      throw wrapRunError(error, created.id, builder.snapshot());
    }
  }

  private async finishDirectoryImport(
    input: {
      adapter: NutritionSourceAdapter;
      directory: string;
      keepStaging: boolean;
      datasetIndex: number;
      datasetCount: number;
      hooks: ImportHooks;
      progressState: ProgressState;
    },
    importId: string,
    translated: NutritionTranslationResult,
    meta: Readonly<Record<string, string | number | boolean | null>>,
    builder: NutritionImportReportBuilder,
  ): Promise<NutritionDatasetImportResult> {
    this.logger.log(
      `Translated ${input.adapter.displayName} import ${importId}: ${translated.foodCount} foods, ${translated.nutrientCount} nutrients, ${translated.portionCount} portions.`,
    );
    if (input.keepStaging) {
      this.logger.log(
        `Kept staging for ${input.adapter.displayName} import ${importId} because keepStaging is set.`,
      );
      builder.setDuration('purgingMs', 0);
      builder.markComplete();
      await saveReport(this.prisma, importId, builder.snapshot());
      await this.report(
        importProgress({
          phase: 'purge',
          datasetIndex: input.datasetIndex,
          datasetCount: input.datasetCount,
          importId,
          previousPercent: input.progressState.lastPercent,
        }),
        input.hooks,
        input.progressState,
      );
      return {
        directory: input.directory,
        importId,
        datasetVersion: translated.import.datasetVersion,
        foodCount: translated.foodCount,
        nutrientCount: translated.nutrientCount,
        portionCount: translated.portionCount,
        stagingPurgedAt: null,
        stagingRowCount: null,
        keepStaging: true,
        report: builder.snapshot(),
        meta,
      };
    }
    const purgeStarted = Date.now();
    const purged = await this.purgeImportUnlocked(importId);
    builder.setDuration('purgingMs', Date.now() - purgeStarted);
    builder.markComplete();
    await saveReport(this.prisma, importId, builder.snapshot());
    this.logger.log(
      `Purged ${purged.rowsDeleted} staging rows for ${input.adapter.displayName} import ${importId}.`,
    );
    await this.report(
      importProgress({
        phase: 'purge',
        datasetIndex: input.datasetIndex,
        datasetCount: input.datasetCount,
        importId,
        previousPercent: input.progressState.lastPercent,
      }),
      input.hooks,
      input.progressState,
    );
    return {
      directory: input.directory,
      importId,
      datasetVersion: translated.import.datasetVersion,
      foodCount: translated.foodCount,
      nutrientCount: translated.nutrientCount,
      portionCount: translated.portionCount,
      stagingPurgedAt: purged.stagingPurgedAt,
      stagingRowCount: purged.stagingRowCount,
      keepStaging: false,
      report: builder.snapshot(),
      meta,
    };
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
          const keepStaging = current.keepStaging === true;
          const rowsDeleted = keepStaging
            ? 0
            : await adapter.deleteStaging(this.prisma, row.id);
          const purgedAt = new Date();
          const interrupted = `${adapter.displayName} staging load was interrupted before it finished.`;
          const report = incompleteReportFrom(readStoredReport(current.report));
          await this.prisma.nutritionImport.update({
            where: { id: row.id },
            data: {
              translationStatus: 'FAILED',
              errorMessage: interrupted,
              errorDetails: interrupted,
              report: asJson(report),
              ...(keepStaging
                ? {}
                : {
                    stagingPurgedAt: purgedAt,
                    stagingRowCount: rowsDeleted,
                  }),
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

  private async resumeFromPathUnlocked(
    request: NutritionImportResumeRequest,
    hooks: ImportHooks,
  ): Promise<NutritionBulkImportResult> {
    await this.recoverInterruptedImportsUnlocked();
    const id = readNutritionImportId(request.importId);
    const existing = await this.prisma.nutritionImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new NutritionImportNotFoundError(id);
    }
    if (request.source !== undefined && existing.source !== request.source) {
      throw new NutritionIngestionError(
        `Nutrition import ${id} is ${existing.source}. This resume command continues ${request.source} imports.`,
      );
    }
    this.assertResumable(existing);
    const adapter = this.registry.get(existing.source);
    const storedFiles = readCheckpointFiles(existing.checkpointFiles);
    const storedOptions = readCheckpointOptions(existing.checkpointOptions);
    if (
      request.options !== undefined &&
      !optionsMatch(storedOptions, request.options)
    ) {
      throw new NutritionIngestionError(
        `Nutrition import ${id} was started with different options. The checkpoint was left unchanged.`,
      );
    }
    const directories = await adapter.discoverDirectories(request.path);
    const matched = await this.matchResumeDirectory(
      adapter,
      directories,
      storedFiles,
      storedOptions,
    );
    const keepStaging = existing.keepStaging === true;
    const skipFoods = existing.checkpointOrdinal ?? 0;
    const counts = readCheckpointCounts(existing.checkpointCounts);
    const builder = restoreBuilder(existing.report);
    builder.markIncomplete();
    const progressState: ProgressState = { lastPercent: 0 };
    await this.report(
      importProgress({
        phase: 'read',
        datasetIndex: 1,
        datasetCount: 1,
        importId: id,
      }),
      hooks,
      progressState,
    );

    if (adapter.importMode === 'independent') {
      const resumed = await this.importIndependentDirectory(
        {
          adapter,
          directory: matched,
          datasetVersion: existing.datasetVersion,
          keepStaging,
          options: storedOptions,
          datasetIndex: 1,
          datasetCount: 1,
          hooks,
          progressState,
          resumeImportId: id,
        },
        {},
        builder,
        storedFiles,
        skipFoods,
      );
      return { datasets: [resumed], skippedDirectories: [] };
    }

    await this.prepareResumeStaging({
      adapter,
      importId: id,
      directory: matched,
      options: storedOptions,
      keepStaging,
      existing,
      builder,
    });
    await this.report(
      importProgress({
        phase: 'translate',
        datasetIndex: 1,
        datasetCount: 1,
        importId: id,
        previousPercent: progressState.lastPercent,
      }),
      hooks,
      progressState,
    );
    const checkpoint: CheckpointSession = {
      importId: id,
      files: storedFiles,
      options: storedOptions,
      skipFoods,
      counts,
    };
    try {
      const translated =
        adapter.importMode === 'relational' &&
        adapter.readStagingGroup !== undefined
          ? await this.translateRelationalUnlocked(
              id,
              adapter,
              storedOptions,
              {
                datasetIndex: 1,
                datasetCount: 1,
                hooks,
                state: progressState,
              },
              builder,
              checkpoint,
            )
          : await this.translateImportUnlocked(
              id,
              storedOptions,
              builder,
              checkpoint,
            );
      const finished = await this.finishDirectoryImport(
        {
          adapter,
          directory: matched,
          keepStaging,
          datasetIndex: 1,
          datasetCount: 1,
          hooks,
          progressState,
        },
        id,
        translated,
        {},
        builder,
      );
      return { datasets: [finished], skippedDirectories: [] };
    } catch (error: unknown) {
      const failure = adapter.classifyFailure(error);
      if (failure !== null) {
        builder.addFailure(failure);
      }
      builder.markFailed(
        builder.snapshot().durations.validatingMs === null
          ? 'validating'
          : 'writing',
      );
      await markFailed(
        this.prisma,
        id,
        adapter.displayName,
        error,
        builder.snapshot(),
      );
      if (!keepStaging) {
        await this.purgeFailedImport(id, adapter.displayName);
      }
      await saveReport(this.prisma, id, builder.snapshot());
      throw wrapRunError(error, id, builder.snapshot());
    }
  }

  private async recoverInterruptedImportsUnlocked(): Promise<void> {
    for (const source of this.registry.sources()) {
      const adapter = this.registry.get(source);
      await this.purgeAbandonedLoadingImports(adapter);
      await this.failAbandonedTranslations(adapter);
    }
  }

  private async failAbandonedTranslations(
    adapter: NutritionSourceAdapter,
  ): Promise<void> {
    const loaded = await this.prisma.nutritionImport.findMany({
      where: {
        source: adapter.importSource,
        translationStatus: 'LOADED',
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of loaded) {
      const cleaned = await tryWithNutritionStagingLoadLock(
        row.id,
        async () => {
          const current = await this.prisma.nutritionImport.findUnique({
            where: { id: row.id },
          });
          if (
            current === null ||
            current.translationStatus !== 'LOADED' ||
            (current.checkpointPhase !== 'writing' &&
              current.checkpointPhase !== 'validating')
          ) {
            return false;
          }
          const interrupted = `${adapter.displayName} import was interrupted before it finished.`;
          const report = incompleteReportFrom(readStoredReport(current.report));
          await this.prisma.nutritionImport.update({
            where: { id: row.id },
            data: {
              translationStatus: 'FAILED',
              errorMessage: interrupted,
              errorDetails: interrupted,
              report: asJson(report),
            },
          });
          if (!current.keepStaging) {
            await this.purgeFailedImport(row.id, adapter.displayName);
          }
          this.logger.log(
            `Marked interrupted ${adapter.displayName} import ${row.id} as failed.`,
          );
          return true;
        },
      );
      if (cleaned === undefined) {
        this.logger.log(
          `Skipped ${adapter.displayName} import ${row.id} because it is still running.`,
        );
      }
    }
  }

  private async supersedeOlderImports(
    source: NutritionImportSource,
  ): Promise<void> {
    await this.prisma.nutritionImport.updateMany({
      where: {
        source,
        resumeSupersededAt: null,
        checkpointPhase: { not: null },
        translationStatus: { in: ['FAILED', 'LOADED', 'LOADING'] },
      },
      data: { resumeSupersededAt: new Date() },
    });
  }

  private assertResumable(row: NutritionImport): void {
    if (row.translationStatus === 'SUCCEEDED') {
      throw new NutritionIngestionError(
        `Nutrition import ${row.id} already succeeded and cannot be resumed.`,
      );
    }
    if (
      row.translationStatus === 'LOADING' ||
      row.translationStatus === 'LOADED'
    ) {
      throw new NutritionIngestionError(
        `Nutrition import ${row.id} is still running and cannot be resumed.`,
      );
    }
    if (row.checkpointPhase === null || row.checkpointFiles === null) {
      throw new NutritionIngestionError(
        `Nutrition import ${row.id} has no checkpoint and cannot be resumed. Start a new import instead.`,
      );
    }
    if (row.resumeSupersededAt !== null) {
      throw new NutritionIngestionError(
        `Nutrition import ${row.id} is no longer resumable because a newer import of ${row.source} has started.`,
      );
    }
    if (
      row.resumeExpiresAt !== null &&
      row.resumeExpiresAt.getTime() <= Date.now()
    ) {
      throw new NutritionIngestionError(
        `Nutrition import ${row.id} can no longer be resumed because its checkpoint expired. Start a new import instead.`,
      );
    }
  }

  private async matchResumeDirectory(
    adapter: NutritionSourceAdapter,
    directories: readonly string[],
    storedFiles: readonly NutritionImportFileFingerprint[],
    options: NutritionSourceOptions,
  ): Promise<string> {
    if (storedFiles.length === 0) {
      throw new NutritionIngestionError(
        'Nutrition import checkpoint is missing file fingerprints.',
      );
    }
    let missing: string[] = [];
    for (const directory of directories) {
      let actual: NutritionImportFileFingerprint[];
      try {
        actual = await this.fingerprintDirectory(adapter, directory, options);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'A source file is missing.';
        throw new NutritionIngestionError(
          `${message} The checkpoint was left unchanged.`,
        );
      }
      missing = missingFingerprintNames(storedFiles, actual);
      if (missing.length > 0) {
        continue;
      }
      if (!fingerprintsMatch(storedFiles, actual)) {
        throw new NutritionIngestionError(
          'The source files do not match the original import. Start a new import instead. The checkpoint was left unchanged.',
        );
      }
      return directory;
    }
    throw new NutritionIngestionError(
      missing.length > 0
        ? `Resume is missing source file ${missing.join(', ')}. The checkpoint was left unchanged.`
        : 'The source files do not match the original import. Start a new import instead. The checkpoint was left unchanged.',
    );
  }

  private async prepareResumeStaging(input: {
    adapter: NutritionSourceAdapter;
    importId: string;
    directory: string;
    options: NutritionSourceOptions;
    keepStaging: boolean;
    existing: NutritionImport;
    builder: NutritionImportReportBuilder;
  }): Promise<void> {
    const reuse =
      input.existing.stagingPurgedAt === null &&
      (input.existing.checkpointPhase === 'writing' ||
        input.existing.checkpointPhase === 'validating');
    if (reuse) {
      const stored =
        input.adapter.countStagingFoods === undefined
          ? 1
          : await input.adapter.countStagingFoods(this.prisma, input.importId);
      if (stored > 0) {
        this.logger.log(
          `Reusing staging for ${input.adapter.displayName} import ${input.importId}.`,
        );
        return;
      }
    }
    if (input.existing.stagingPurgedAt === null) {
      await input.adapter.deleteStaging(this.prisma, input.importId);
    }
    await this.prisma.nutritionImport.update({
      where: { id: input.importId },
      data: {
        translationStatus: 'LOADING',
        stagingPurgedAt: null,
        errorMessage: null,
        errorDetails: null,
      },
    });
    if (
      adapterUsesStreaming(input.adapter) &&
      input.adapter.stageFromDirectory !== undefined
    ) {
      await withNutritionStagingLoadLock(input.importId, async () => {
        await input.adapter.stageFromDirectory!(
          this.prisma,
          input.importId,
          input.directory,
          input.options,
          {},
        );
        await this.prisma.nutritionImport.update({
          where: { id: input.importId },
          data: { translationStatus: 'LOADED', loadedAt: new Date() },
        });
      });
      return;
    }
    const files = await input.adapter.readFiles(input.directory);
    const prepared = input.adapter.prepareFiles(
      input.directory,
      files,
      input.options,
    );
    if (isSkippedDataset(prepared)) {
      throw new NutritionIngestionError(prepared.reason);
    }
    const rows = input.adapter.parseFiles(prepared.files);
    await withNutritionStagingLoadLock(input.importId, async () => {
      await input.adapter.insertStaging(this.prisma, input.importId, rows);
      await this.prisma.nutritionImport.update({
        where: { id: input.importId },
        data: { translationStatus: 'LOADED', loadedAt: new Date() },
      });
    });
  }

  private async fingerprintDirectory(
    adapter: NutritionSourceAdapter,
    directory: string,
    options: NutritionSourceOptions,
  ): Promise<NutritionImportFileFingerprint[]> {
    const files = await listAdapterInputFiles(adapter, directory, options);
    if (files.length === 0) {
      throw new NutritionIngestionError(
        `No source files were found in ${directory}.`,
      );
    }
    return fingerprintInputFiles(files);
  }

  private async saveCheckpoint(
    importId: string,
    checkpoint: {
      phase: NutritionImportCheckpointPhase;
      file: string | null;
      ordinal: number;
      counts: NutritionImportCheckpointCounts;
      options: NutritionSourceOptions;
      files: NutritionImportFileFingerprint[];
    },
  ): Promise<void> {
    await this.prisma.nutritionImport.update({
      where: { id: importId },
      data: checkpointWriteData(checkpoint),
    });
  }

  private async openCheckpointSession(
    importId: string,
    directory: string,
    adapter: NutritionSourceAdapter,
    options: NutritionSourceOptions,
  ): Promise<CheckpointSession> {
    const files = await this.fingerprintDirectory(adapter, directory, options);
    return {
      importId,
      files,
      options,
      skipFoods: 0,
      counts: emptyCheckpointCounts(),
    };
  }

  private async rebuildLinkedFoodsAfterImport(source: string): Promise<void> {
    if (this.linkedFoods === undefined) {
      return;
    }
    try {
      await this.linkedFoods.rebuildAfterImport(source, {
        lockAlreadyHeld: true,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Linked food rebuild after import failed.';
      this.logger.error(
        `Linked food rebuild after ${source} import failed: ${message}`,
      );
    }
  }

  private async report(
    progress: NutritionImportProgress,
    hooks: ImportHooks,
    state?: ProgressState,
  ): Promise<void> {
    const progressPercent = Math.max(
      state?.lastPercent ?? 0,
      progress.progressPercent,
    );
    const next = { ...progress, progressPercent };
    if (state !== undefined) {
      state.lastPercent = progressPercent;
    }
    const counters = formatNutritionProgressCounters(next);
    this.logger.log(
      counters === null ? next.stageLabel : `${next.stageLabel}: ${counters}`,
    );
    await hooks.onProgress?.(next);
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
    report: readStoredReport(row.report),
    resumable: isImportResumable(row),
    checkpointPhase: row.checkpointPhase,
    checkpointOrdinal: row.checkpointOrdinal,
    resumeExpiresAt: row.resumeExpiresAt,
  };
}

function isImportResumable(row: NutritionImport): boolean {
  return (
    row.translationStatus === 'FAILED' &&
    row.checkpointPhase !== null &&
    row.checkpointFiles !== null &&
    row.resumeSupersededAt === null &&
    (row.resumeExpiresAt === null || row.resumeExpiresAt.getTime() > Date.now())
  );
}

async function failIncompleteLoad(
  prisma: PrismaService,
  importId: string,
  adapter: NutritionSourceAdapter,
  error: unknown,
  report: NutritionImportReport,
  keepStaging: boolean,
): Promise<void> {
  const message =
    error instanceof Error
      ? error.message
      : `${adapter.displayName} staging load failed.`;
  try {
    const rowsDeleted = keepStaging
      ? 0
      : await adapter.deleteStaging(prisma, importId);
    await prisma.nutritionImport.update({
      where: { id: importId },
      data: {
        translationStatus: 'FAILED',
        errorMessage: message.slice(0, 4000),
        errorDetails: message.slice(0, 8000),
        report: asJson(report),
        ...(keepStaging
          ? {}
          : {
              stagingPurgedAt: new Date(),
              stagingRowCount: rowsDeleted,
            }),
      },
    });
  } catch (cleanupError: unknown) {
    const cleanupMessage =
      cleanupError instanceof Error ? cleanupError.message : 'unknown error';
    throw new NutritionIngestionError(
      `${message} The incomplete staging load could not be marked failed: ${cleanupMessage}`,
    );
  }
}

async function markFailed(
  prisma: PrismaService,
  importId: string,
  displayName: string,
  error: unknown,
  report: NutritionImportReport,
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
        report: asJson(report),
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
  counters?: NutritionStreamCounters;
  previousPercent?: number;
}): NutritionImportProgress {
  const stage =
    input.counters === undefined
      ? importPhaseProgress(input.phase)
      : importPhaseProgressWithCounters(
          input.phase,
          input.counters,
          input.previousPercent ?? 0,
        );
  const counters = formatNutritionProgressCounters(input.counters ?? {});
  return {
    phase: input.phase,
    message:
      counters === null ? stage.stageLabel : `${stage.stageLabel}: ${counters}`,
    datasetIndex: input.datasetIndex,
    datasetCount: input.datasetCount,
    importId: input.importId,
    progressPercent: Math.max(
      input.previousPercent ?? 0,
      stage.progressPercent,
    ),
    stageLabel: stage.stageLabel,
    processedRows: input.counters?.processedRows,
    processedBytes: input.counters?.processedBytes,
    totalBytes: input.counters?.totalBytes,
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

function asJson(report: NutritionImportReport): Prisma.InputJsonValue {
  return report as unknown as Prisma.InputJsonValue;
}

function readStoredReport(
  value: Prisma.JsonValue | null,
): NutritionImportReport | null {
  if (value === null) {
    return null;
  }
  try {
    return parseNutritionImportReport(value, 'nutrition-import-report', 200);
  } catch {
    return null;
  }
}

async function saveReport(
  prisma: PrismaService,
  importId: string,
  report: NutritionImportReport,
): Promise<void> {
  await prisma.nutritionImport.update({
    where: { id: importId },
    data: { report: asJson(report) },
  });
}

function restoreBuilder(
  value: Prisma.JsonValue | null,
): NutritionImportReportBuilder {
  const builder = new NutritionImportReportBuilder();
  const stored = readStoredReport(value);
  if (stored !== null) {
    builder.restore(stored);
  }
  return builder;
}

function wrapRunError(
  error: unknown,
  importId: string | null,
  report: NutritionImportReport | null,
): NutritionImportRunError {
  if (error instanceof NutritionImportRunError) {
    return error;
  }
  const message =
    error instanceof Error ? error.message : 'Nutrition import failed.';
  return new NutritionImportRunError(message, importId, report);
}

async function existingNutrientCodeSet(
  prisma: PrismaService,
  nutrients: readonly { code: string; legacyCodes: readonly string[] }[],
): Promise<Set<string>> {
  const codes = [
    ...new Set(
      nutrients.flatMap((nutrient) => [nutrient.code, ...nutrient.legacyCodes]),
    ),
  ];
  if (codes.length === 0) {
    return new Set();
  }
  const existing = await prisma.nutrient.findMany({
    where: { code: { in: codes } },
    select: { code: true },
  });
  const found = new Set(existing.map((row) => row.code));
  const matched = new Set<string>();
  for (const nutrient of nutrients) {
    if (
      found.has(nutrient.code) ||
      nutrient.legacyCodes.some((code) => found.has(code))
    ) {
      matched.add(nutrient.code);
    }
  }
  return matched;
}

async function existingFoodSourceIds(
  prisma: PrismaService,
  source: CatalogImportFoodSource,
  sourceIds: readonly string[],
): Promise<Set<string>> {
  if (sourceIds.length === 0) {
    return new Set();
  }
  const rows = await prisma.food.findMany({
    where: {
      source,
      sourceId: { in: [...sourceIds] },
    },
    select: { sourceId: true },
  });
  return new Set(
    rows
      .map((row) => row.sourceId)
      .filter((sourceId): sourceId is string => sourceId !== null),
  );
}
