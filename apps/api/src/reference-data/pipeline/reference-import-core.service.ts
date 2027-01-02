import { Injectable, Logger } from '@nestjs/common';
import { parseReferenceImportReport } from '@vita/core';
import { basename } from 'node:path';
import type { ReferenceImportReport } from '@vita/types';
import { Prisma, type ReferenceImport } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { hasControlCharacter } from '../../repository/plain-text.js';
import {
  ReferenceImportRunError,
  ReferenceImportError,
} from './reference-import.error.js';
import { DomainWriterRegistry } from './domain-writer-registry.js';
import type {
  DomainImportSummary,
  DomainTranslationWriter,
  DomainWriterState,
} from './domain-translation-writer.js';
import { licenseSnapshotFrom } from '../reference-data.types.js';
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
  REFERENCE_IMPORT_RESUME_TTL_MS,
  type ReferenceImportCheckpointCounts,
  type ReferenceImportCheckpointPhase,
  type ReferenceImportFileFingerprint,
} from './reference-import-checkpoint.js';
import {
  tryWithReferenceImportRunLock,
  tryWithReferenceStagingLoadLock,
  withReferenceImportRunLock,
  withReferenceStagingLoadLock,
} from './reference-import-lock.js';
import {
  formatReferenceProgressCounters,
  importPhaseProgress,
  importPhaseProgressWithCounters,
  type ReferenceImportProgressPhase,
} from './reference-import-progress.js';
import {
  ReferenceImportReportBuilder,
  incompleteReportFrom,
} from './reference-import-report.js';
import type {
  ReferenceSourceAdapter,
  ReferenceSourceOptions,
  ReferenceStreamCounters,
} from './reference-source-adapter.js';
import {
  adapterUsesStreaming,
  isSkippedDataset,
} from './reference-source-adapter.js';
import { ReferenceSourceRegistry } from './reference-source-registry.js';

const VERSION_MAX = 200;
const TRANSLATION_TIMEOUT_MS = 120_000;
const IMPORT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ReferenceImportRecord {
  id: string;
  source: string;
  sourceCode: string;
  domain: string;
  datasetVersion: string;
  loadedAt: Date;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  translatedAt: Date | null;
  errorMessage: string | null;
  errorDetails: string | null;
  stagingPurgedAt: Date | null;
  entityCounts: Record<string, number> | null;
  totalImportedCount: number | null;
  stagingRowCount: number | null;
  report: ReferenceImportReport | null;
  resumable: boolean;
  checkpointPhase: string | null;
  checkpointOrdinal: number | null;
  resumeExpiresAt: Date | null;
}

export interface ReferenceTranslationResult {
  import: ReferenceImportRecord;
  entityCounts: Record<string, number>;
  totalImportedCount: number;
}

export interface ReferenceAcquireDurations {
  downloadingMs?: number | null;
  extractingMs?: number | null;
}

export interface ReferenceImportRequest {
  source: string;
  path: string;
  datasetVersion: string;
  keepStaging: boolean;
  options?: ReferenceSourceOptions;
  acquireDurations?: ReferenceAcquireDurations;
}

export interface ReferenceImportResumeRequest {
  importId: string;
  path: string;
  source?: string;
  options?: ReferenceSourceOptions;
}

export interface ReferenceImportProgress {
  phase: ReferenceImportProgressPhase;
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

export interface ReferenceDatasetImportResult {
  directory: string;
  importId: string;
  datasetVersion: string;
  entityCounts: Record<string, number>;
  totalImportedCount: number;
  stagingPurgedAt: string | null;
  stagingRowCount: number | null;
  keepStaging: boolean;
  report: ReferenceImportReport | null;
  meta: Readonly<Record<string, string | number | boolean | null>>;
}

export interface ReferenceSkippedDirectory {
  directory: string;
  reason: string;
}

export interface ReferenceBulkImportResult {
  datasets: ReferenceDatasetImportResult[];
  skippedDirectories: ReferenceSkippedDirectory[];
}

export interface ReferencePruneImportResult {
  importId: string;
  source: string;
  datasetVersion: string;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  stagingPurgedAt: string;
  stagingRowCount: number;
  alreadyPurged: boolean;
  rowsDeleted: number;
}

export interface ReferencePruneResult {
  imports: ReferencePruneImportResult[];
  purgedImportCount: number;
  purgedRowCount: number;
}

export class ReferenceImportNotFoundError extends ReferenceImportError {
  constructor(id: string) {
    super(`Reference import ${id} was not found.`);
    this.name = 'ReferenceImportNotFoundError';
  }
}

interface ImportHooks {
  onProgress?: (progress: ReferenceImportProgress) => void | Promise<void>;
}

interface ProgressState {
  lastPercent: number;
}

interface CheckpointSession {
  importId: string;
  files: ReferenceImportFileFingerprint[];
  options: ReferenceSourceOptions;
  skipRows: number;
  counts: ReferenceImportCheckpointCounts;
}

/**
 * Source-agnostic reference-data import lifecycle.
 * Staging, file layout, and translation stay on the source adapter.
 * Domain writers persist translated batches in grouped short transactions.
 */
@Injectable()
export class ReferenceImportCoreService {
  private readonly logger = new Logger(ReferenceImportCoreService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: ReferenceSourceRegistry,
    private readonly writers: DomainWriterRegistry,
  ) {}

  adapter(source: string): ReferenceSourceAdapter {
    return this.registry.get(source);
  }

  registeredSources(): string[] {
    return this.registry.sources();
  }

  async getImport(importId: string): Promise<ReferenceImportRecord> {
    const id = readReferenceImportId(importId);
    const existing = await this.prisma.referenceImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new ReferenceImportError(`Reference import ${id} was not found.`);
    }
    return toImportRecord(existing);
  }

  async loadStaging(input: {
    source: string;
    datasetVersion: string;
    files: unknown;
    keepStaging?: boolean;
  }): Promise<ReferenceImportRecord> {
    return withReferenceImportRunLock(() => this.loadStagingUnlocked(input));
  }

  async translateImport(
    importId: string,
    options: ReferenceSourceOptions = {},
  ): Promise<ReferenceTranslationResult> {
    return withReferenceImportRunLock(async () => {
      try {
        const result = await this.translateImportUnlocked(importId, options);
        await this.runAfterImport(result.import.sourceCode, true);
        return result;
      } catch (error: unknown) {
        const existing = await this.prisma.referenceImport.findUnique({
          where: { id: readReferenceImportId(importId) },
          select: { sourceCode: true },
        });
        if (existing !== null) {
          await this.runAfterImport(existing.sourceCode, false);
        }
        throw error;
      }
    });
  }

  async importFromPath(
    request: ReferenceImportRequest,
    hooks: ImportHooks = {},
  ): Promise<ReferenceBulkImportResult> {
    return withReferenceImportRunLock(async () => {
      try {
        const result = await this.importFromPathUnlocked(request, hooks);
        await this.runAfterImport(request.source, true);
        return result;
      } catch (error: unknown) {
        await this.runAfterImport(request.source, false);
        throw error;
      }
    });
  }

  async resumeFromPath(
    request: ReferenceImportResumeRequest,
    hooks: ImportHooks = {},
  ): Promise<ReferenceBulkImportResult> {
    return withReferenceImportRunLock(async () => {
      try {
        const result = await this.resumeFromPathUnlocked(request, hooks);
        const existing = await this.prisma.referenceImport.findUnique({
          where: { id: readReferenceImportId(request.importId) },
          select: { sourceCode: true },
        });
        if (existing !== null) {
          await this.runAfterImport(existing.sourceCode, true);
        }
        return result;
      } catch (error: unknown) {
        const existing = await this.prisma.referenceImport.findUnique({
          where: { id: readReferenceImportId(request.importId) },
          select: { sourceCode: true },
        });
        if (existing !== null) {
          await this.runAfterImport(existing.sourceCode, false);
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
    await tryWithReferenceImportRunLock(async () => {
      await this.recoverInterruptedImportsUnlocked();
    });
  }

  async resumeAcquireDatasetId(importId: string): Promise<string | null> {
    const id = readReferenceImportId(importId);
    const existing = await this.prisma.referenceImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new ReferenceImportNotFoundError(id);
    }
    const options = readCheckpointOptions(existing.checkpointOptions);
    return typeof options.acquireDatasetId === 'string'
      ? options.acquireDatasetId
      : null;
  }

  async pruneStaging(input: {
    importId?: string;
    source?: string;
  }): Promise<ReferencePruneResult> {
    return withReferenceImportRunLock(() => this.pruneStagingUnlocked(input));
  }

  async saveAcquireDurations(
    importId: string,
    durations: ReferenceAcquireDurations,
  ): Promise<ReferenceImportReport | null> {
    const id = readReferenceImportId(importId);
    const existing = await this.prisma.referenceImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new ReferenceImportNotFoundError(id);
    }
    const builder = new ReferenceImportReportBuilder();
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
      source: string;
      datasetVersion: string;
      files: unknown;
      keepStaging?: boolean;
    },
    builder = new ReferenceImportReportBuilder(),
    preserveReadCounts = false,
  ): Promise<ReferenceImportRecord> {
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
    const created = await this.prisma.referenceImport.create({
      data: {
        sourceCode: adapter.sourceCode,
        domain: adapter.domain,
        transformationVersion: adapter.transformationVersion,
        licenseSnapshot: await licenseSnapshotFor(this.prisma, adapter),
        datasetVersion,
        loadedAt: new Date(),
        translationStatus: 'LOADING',
        keepStaging: input.keepStaging === true,
        report: asJson(builder.snapshot()),
      },
    });
    try {
      return await withReferenceStagingLoadLock(created.id, async () => {
        const current = await this.prisma.referenceImport.findUnique({
          where: { id: created.id },
        });
        if (current === null || current.translationStatus !== 'LOADING') {
          throw new ReferenceImportError(
            `Reference import ${created.id} staging load was interrupted.`,
          );
        }
        await adapter.insertStaging(this.prisma, created.id, rows);
        builder.setDuration('stagingMs', Date.now() - stagingStarted);
        const saved = await this.prisma.referenceImport.update({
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
   * A failed plan writes no domain rows. The domain writer prepares any
   * shared definitions, then Core writes bounded batches in short
   * transactions. The import is marked SUCCEEDED only after every batch
   * is written.
   */
  private async translateImportUnlocked(
    importId: string,
    options: ReferenceSourceOptions,
    builder?: ReferenceImportReportBuilder,
    checkpoint?: CheckpointSession,
  ): Promise<ReferenceTranslationResult> {
    const id = readReferenceImportId(importId);
    const existing = await this.prisma.referenceImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new ReferenceImportError(`Reference import ${id} was not found.`);
    }
    const adapter = this.registry.get(existing.sourceCode);
    if (existing.translationStatus === 'LOADING') {
      throw new ReferenceImportError(
        `Reference import ${id} is still loading staging and cannot be translated.`,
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
        adapter.countStagingGroups !== undefined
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
      assertPlanSource(plan, adapter);
      report.setDuration('validatingMs', Date.now() - validateStarted);
      await saveReport(this.prisma, id, report.snapshot());

      const writeStarted = Date.now();
      const summary = await this.writePlan(
        adapter,
        plan,
        report,
        id,
        checkpoint,
      );
      report.setDuration('writingMs', Date.now() - writeStarted);
      const saved = await this.prisma.referenceImport.update({
        where: { id },
        data: {
          translationStatus: 'SUCCEEDED',
          translatedAt: new Date(),
          errorMessage: null,
          errorDetails: null,
          entityCounts: summary.entityCounts,
          totalImportedCount: summary.totalImportedCount,
          report: asJson(report.snapshot()),
        },
      });
      return {
        import: toImportRecord(saved),
        entityCounts: summary.entityCounts,
        totalImportedCount: summary.totalImportedCount,
      };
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

  private writerFor(adapter: ReferenceSourceAdapter): DomainTranslationWriter {
    return this.writers.get(adapter.domain);
  }

  private async writePlan(
    adapter: ReferenceSourceAdapter,
    plan: unknown,
    report?: ReferenceImportReportBuilder,
    importId?: string,
    checkpoint?: CheckpointSession,
  ): Promise<DomainImportSummary> {
    const writer = this.writerFor(adapter);
    const state = writer.createState();
    writer.observePlan?.(plan, state);
    writer.finishObserve?.(state);
    await writer.prepareImport?.(
      this.prisma,
      {
        importId: importId ?? '',
        sourceCode: adapter.sourceCode,
        domain: adapter.domain,
      },
      state,
    );
    if (report !== undefined && importId !== undefined) {
      await saveReport(this.prisma, importId, report.snapshot());
    }
    const batches = writer.splitBatches?.(plan) ?? [plan];
    const skip = checkpoint?.skipRows ?? 0;
    let written = 0;
    let seen = 0;
    let entityCounts = { ...(checkpoint?.counts.entityCounts ?? {}) };
    for (const batch of batches) {
      const batchRows = planSize(writer, batch);
      if (seen + batchRows <= skip) {
        seen += batchRows;
        written = seen;
        continue;
      }
      seen += batchRows;
      await this.prisma.$transaction(
        async (tx) => {
          const result = await writer.writeBatch(
            tx,
            {
              importId: importId ?? '',
              sourceCode: adapter.sourceCode,
              domain: adapter.domain,
            },
            batch,
            state,
          );
          written += result.processedRows;
          entityCounts = mergeEntityCounts(entityCounts, result.entityCounts);
          if (report !== undefined) {
            applyWriteCounts(report, result);
          }
          if (checkpoint !== undefined) {
            checkpoint.counts = {
              processedRows: written,
              entityCounts,
            };
          }
          if (importId !== undefined) {
            await tx.referenceImport.update({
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
    return summarizeWrite(writer, plan, state, written, entityCounts);
  }

  /**
   * Relational sources validate every group before any domain write, then
   * write bounded groups through the registered domain writer.
   */
  private async translateRelationalUnlocked(
    importId: string,
    adapter: ReferenceSourceAdapter,
    options: ReferenceSourceOptions,
    progress?: {
      datasetIndex: number;
      datasetCount: number;
      hooks: ImportHooks;
      state: ProgressState;
    },
    report?: ReferenceImportReportBuilder,
    checkpoint?: CheckpointSession,
  ): Promise<ReferenceTranslationResult> {
    const builder = report ?? new ReferenceImportReportBuilder();
    const validateStarted = Date.now();
    if (adapter.validateStaging !== undefined) {
      await adapter.validateStaging(this.prisma, importId, options);
    }
    const resumeWrite = (checkpoint?.skipRows ?? 0) > 0;
    if (adapter.inspectStoredStaging !== undefined && !resumeWrite) {
      builder.applyInspection(
        await adapter.inspectStoredStaging(this.prisma, importId, options),
      );
    }
    const lookups = await adapter.loadLookups!(this.prisma, importId);
    const groupTotal = await adapter.countStagingGroups!(this.prisma, importId);
    const writer = this.writerFor(adapter);
    const state = writer.createState();
    for (let offset = 0; offset < groupTotal; offset += REFERENCE_WRITE_GROUP) {
      const group = await adapter.readStagingGroup!(
        this.prisma,
        importId,
        offset,
        REFERENCE_WRITE_GROUP,
      );
      const plan = adapter.translateGroup!(group, lookups, options);
      assertPlanSource(plan, adapter);
      writer.observePlan?.(plan, state);
    }
    writer.finishObserve?.(state);
    builder.setDuration('validatingMs', Date.now() - validateStarted);
    await saveReport(this.prisma, importId, builder.snapshot());

    const writeStarted = Date.now();
    await writer.prepareImport?.(
      this.prisma,
      {
        importId,
        sourceCode: adapter.sourceCode,
        domain: adapter.domain,
      },
      state,
    );
    await saveReport(this.prisma, importId, builder.snapshot());

    let writtenRows = checkpoint?.skipRows ?? 0;
    let entityCounts = { ...(checkpoint?.counts.entityCounts ?? {}) };
    for (
      let offset = writtenRows;
      offset < groupTotal;
      offset += REFERENCE_WRITE_GROUP
    ) {
      const group = await adapter.readStagingGroup!(
        this.prisma,
        importId,
        offset,
        REFERENCE_WRITE_GROUP,
      );
      const plan = adapter.translateGroup!(group, lookups, options);
      const batches = writer.splitBatches?.(plan) ?? [plan];
      for (const batch of batches) {
        await this.prisma.$transaction(
          async (tx) => {
            const result = await writer.writeBatch(
              tx,
              {
                importId,
                sourceCode: adapter.sourceCode,
                domain: adapter.domain,
              },
              batch,
              state,
            );
            writtenRows += result.processedRows;
            entityCounts = mergeEntityCounts(entityCounts, result.entityCounts);
            applyWriteCounts(builder, result);
            const counts: ReferenceImportCheckpointCounts = {
              processedRows: writtenRows,
              entityCounts,
            };
            if (checkpoint !== undefined) {
              checkpoint.counts = counts;
            }
            await tx.referenceImport.update({
              where: { id: importId },
              data: {
                report: asJson(builder.snapshot()),
                ...(checkpoint === undefined
                  ? {}
                  : checkpointWriteData({
                      phase: 'writing',
                      file: null,
                      ordinal: writtenRows,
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
              processedRows: writtenRows,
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

    const summary = summarizeWrite(
      writer,
      undefined,
      state,
      writtenRows,
      entityCounts,
    );
    const saved = await this.prisma.referenceImport.update({
      where: { id: importId },
      data: {
        translationStatus: 'SUCCEEDED',
        translatedAt: new Date(),
        errorMessage: null,
        errorDetails: null,
        entityCounts: summary.entityCounts,
        totalImportedCount: summary.totalImportedCount,
        report: asJson(builder.snapshot()),
      },
    });
    return {
      import: toImportRecord(saved),
      entityCounts: summary.entityCounts,
      totalImportedCount: summary.totalImportedCount,
    };
  }

  private async importFromPathUnlocked(
    request: ReferenceImportRequest,
    hooks: ImportHooks,
  ): Promise<ReferenceBulkImportResult> {
    const adapter = this.registry.get(request.source);
    const datasetVersion = readDatasetVersion(request.datasetVersion);
    const keepStaging = request.keepStaging === true;
    const options = {
      ...(request.options ?? {}),
      keepStaging,
    };
    const directories = await adapter.discoverDirectories(request.path);
    await this.recoverInterruptedImportsUnlocked();
    await this.supersedeOlderImports(adapter.sourceCode);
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

    const datasets: ReferenceDatasetImportResult[] = [];
    const skippedDirectories: ReferenceSkippedDirectory[] = [];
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
        if (error instanceof ReferenceImportRunError) {
          throw new ReferenceImportRunError(
            detailed,
            error.importId,
            error.report,
          );
        }
        throw new ReferenceImportError(detailed);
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
    adapter: ReferenceSourceAdapter;
    directory: string;
    datasetVersion: string;
    keepStaging: boolean;
    options: ReferenceSourceOptions;
    datasetIndex: number;
    datasetCount: number;
    hooks: ImportHooks;
    acquireDurations?: ReferenceAcquireDurations;
    progressState: ProgressState;
    resumeImportId?: string;
  }): Promise<
    ReferenceDatasetImportResult | { skipped: true; reason: string }
  > {
    if (adapterUsesStreaming(input.adapter)) {
      return this.importStreamingDirectory(input);
    }
    const builder = new ReferenceImportReportBuilder();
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
          source: input.adapter.sourceCode,
          datasetVersion: input.datasetVersion,
          files: prepared.files,
          keepStaging: input.keepStaging,
        },
        builder,
        true,
      );
    } catch (error: unknown) {
      if (error instanceof ReferenceImportRunError && error.importId !== null) {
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
          skipRows: 0,
          counts: emptyCheckpointCounts(),
        },
      );
      this.logger.log(
        `Translated ${input.adapter.displayName} import ${staged.id}: ${translated.totalImportedCount} records.`,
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
          entityCounts: translated.entityCounts,
          totalImportedCount: translated.totalImportedCount,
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
        entityCounts: translated.entityCounts,
        totalImportedCount: translated.totalImportedCount,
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
      const stored = await this.prisma.referenceImport.findUnique({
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
      adapter: ReferenceSourceAdapter;
      datasetVersion: string;
      keepStaging: boolean;
    },
    builder: ReferenceImportReportBuilder,
    error: unknown,
  ): Promise<{ id: string; report: ReferenceImportReport }> {
    const message =
      error instanceof Error
        ? error.message
        : `${input.adapter.displayName} import failed.`;
    const report = builder.snapshot();
    const created = await this.prisma.referenceImport.create({
      data: {
        sourceCode: input.adapter.sourceCode,
        domain: input.adapter.domain,
        transformationVersion: input.adapter.transformationVersion,
        licenseSnapshot: await licenseSnapshotFor(this.prisma, input.adapter),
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
    adapter: ReferenceSourceAdapter;
    directory: string;
    datasetVersion: string;
    keepStaging: boolean;
    options: ReferenceSourceOptions;
    datasetIndex: number;
    datasetCount: number;
    hooks: ImportHooks;
    acquireDurations?: ReferenceAcquireDurations;
    progressState: ProgressState;
    resumeImportId?: string;
  }): Promise<
    ReferenceDatasetImportResult | { skipped: true; reason: string }
  > {
    const builder = new ReferenceImportReportBuilder();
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
      throw new ReferenceImportError(
        `${input.adapter.displayName} cannot stream this dataset.`,
      );
    }

    const created = await this.prisma.referenceImport.create({
      data: {
        sourceCode: input.adapter.sourceCode,
        domain: input.adapter.domain,
        transformationVersion: input.adapter.transformationVersion,
        licenseSnapshot: await licenseSnapshotFor(this.prisma, input.adapter),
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
      await withReferenceStagingLoadLock(created.id, async () => {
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
        await this.prisma.referenceImport.update({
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
          skipRows: 0,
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
      adapter: ReferenceSourceAdapter;
      directory: string;
      datasetVersion: string;
      keepStaging: boolean;
      options: ReferenceSourceOptions;
      datasetIndex: number;
      datasetCount: number;
      hooks: ImportHooks;
      progressState: ProgressState;
      resumeImportId?: string;
    },
    meta: Readonly<Record<string, string | number | boolean | null>>,
    builder = new ReferenceImportReportBuilder(),
    fingerprints: ReferenceImportFileFingerprint[] = [],
    skipRows = 0,
  ): Promise<ReferenceDatasetImportResult> {
    if (
      input.adapter.streamIndependentBatches === undefined ||
      input.adapter.stageIndependentBatch === undefined ||
      input.adapter.translateIndependentBatch === undefined
    ) {
      throw new ReferenceImportError(
        `${input.adapter.displayName} cannot stream independent records.`,
      );
    }
    const created =
      input.resumeImportId === undefined
        ? await this.prisma.referenceImport.create({
            data: {
              sourceCode: input.adapter.sourceCode,
              domain: input.adapter.domain,
              transformationVersion: input.adapter.transformationVersion,
              licenseSnapshot: await licenseSnapshotFor(
                this.prisma,
                input.adapter,
              ),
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
        : await this.prisma.referenceImport.update({
            where: { id: input.resumeImportId },
            data: {
              translationStatus: 'LOADING',
              errorMessage: null,
              errorDetails: null,
            },
          });
    let writtenRows = 0;
    let entityCounts: Record<string, number> = {};
    if (skipRows > 0) {
      const stored = await this.prisma.referenceImport.findUnique({
        where: { id: created.id },
      });
      const counts = readCheckpointCounts(stored?.checkpointCounts ?? null);
      writtenRows = counts.processedRows;
      entityCounts = { ...counts.entityCounts };
    }
    const writer = this.writerFor(input.adapter);
    const state = writer.createState();
    try {
      await withReferenceStagingLoadLock(created.id, async () => {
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
          assertPlanSource(plan, input.adapter);
          writer.observePlan?.(plan, state);
          writer.finishObserve?.(state);
          await writer.prepareImport?.(
            this.prisma,
            {
              importId: created.id,
              sourceCode: input.adapter.sourceCode,
              domain: input.adapter.domain,
            },
            state,
          );
          const batches = writer.splitBatches?.(plan) ?? [plan];
          for (const next of batches) {
            await this.prisma.$transaction(
              async (tx) => {
                const result = await writer.writeBatch(
                  tx,
                  {
                    importId: created.id,
                    sourceCode: input.adapter.sourceCode,
                    domain: input.adapter.domain,
                  },
                  next,
                  state,
                );
                writtenRows += result.processedRows;
                entityCounts = mergeEntityCounts(
                  entityCounts,
                  result.entityCounts,
                );
                await tx.referenceImport.update({
                  where: { id: created.id },
                  data: checkpointWriteData({
                    phase: 'writing',
                    file: null,
                    ordinal: batch.counters.processedRows,
                    counts: {
                      processedRows: writtenRows,
                      entityCounts,
                    },
                    options: input.options,
                    files: fingerprints,
                  }),
                });
              },
              { timeout: TRANSLATION_TIMEOUT_MS },
            );
          }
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
        await this.prisma.referenceImport.update({
          where: { id: created.id },
          data: { translationStatus: 'LOADED', loadedAt: new Date() },
        });
      });
      const summary = summarizeWrite(
        writer,
        undefined,
        state,
        writtenRows,
        entityCounts,
      );
      const totalImportedCount = Math.max(
        summary.totalImportedCount,
        writtenRows,
      );
      const translated = {
        import: toImportRecord(
          await this.prisma.referenceImport.update({
            where: { id: created.id },
            data: {
              translationStatus: 'SUCCEEDED',
              translatedAt: new Date(),
              errorMessage: null,
              errorDetails: null,
              entityCounts: summary.entityCounts,
              totalImportedCount,
            },
          }),
        ),
        entityCounts: summary.entityCounts,
        totalImportedCount,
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
      adapter: ReferenceSourceAdapter;
      directory: string;
      keepStaging: boolean;
      datasetIndex: number;
      datasetCount: number;
      hooks: ImportHooks;
      progressState: ProgressState;
    },
    importId: string,
    translated: ReferenceTranslationResult,
    meta: Readonly<Record<string, string | number | boolean | null>>,
    builder: ReferenceImportReportBuilder,
  ): Promise<ReferenceDatasetImportResult> {
    this.logger.log(
      `Translated ${input.adapter.displayName} import ${importId}: ${translated.totalImportedCount} records.`,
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
        entityCounts: translated.entityCounts,
        totalImportedCount: translated.totalImportedCount,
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
      entityCounts: translated.entityCounts,
      totalImportedCount: translated.totalImportedCount,
      stagingPurgedAt: purged.stagingPurgedAt,
      stagingRowCount: purged.stagingRowCount,
      keepStaging: false,
      report: builder.snapshot(),
      meta,
    };
  }

  private async pruneStagingUnlocked(input: {
    importId?: string;
    source?: string;
  }): Promise<ReferencePruneResult> {
    if (input.importId !== undefined) {
      const one = await this.purgeImportUnlocked(input.importId, input.source);
      return {
        imports: [one],
        purgedImportCount: one.alreadyPurged ? 0 : 1,
        purgedRowCount: one.rowsDeleted,
      };
    }

    const pending = await this.prisma.referenceImport.findMany({
      where: {
        stagingPurgedAt: null,
        ...(input.source === undefined ? {} : { sourceCode: input.source }),
      },
      select: { id: true, sourceCode: true },
      orderBy: { loadedAt: 'asc' },
    });
    const selected = pending.filter((row) =>
      input.source === undefined
        ? this.registry.has(row.sourceCode)
        : row.sourceCode === input.source,
    );
    if (selected.length === 0) {
      this.logger.log('No reference import staging was waiting to be purged.');
      return { imports: [], purgedImportCount: 0, purgedRowCount: 0 };
    }

    const imports: ReferencePruneImportResult[] = [];
    for (const row of selected) {
      imports.push(await this.purgeImportUnlocked(row.id, input.source));
    }
    const purgedRowCount = imports.reduce(
      (sum, row) => sum + row.rowsDeleted,
      0,
    );
    this.logger.log(
      `Purged staging for ${imports.length} reference import${imports.length === 1 ? '' : 's'} (${purgedRowCount} rows).`,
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
    adapter: ReferenceSourceAdapter,
  ): Promise<void> {
    await this.purgeAbandonedLoadingImports(adapter);
    const failed = await this.prisma.referenceImport.findMany({
      where: {
        sourceCode: adapter.sourceCode,
        translationStatus: 'FAILED',
        keepStaging: false,
        stagingPurgedAt: null,
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of failed) {
      const purged = await this.purgeImportUnlocked(row.id, adapter.sourceCode);
      this.logger.log(
        `Purged ${purged.rowsDeleted} staging rows left by failed ${adapter.displayName} import ${row.id}.`,
      );
    }
  }

  private async purgeAbandonedLoadingImports(
    adapter: ReferenceSourceAdapter,
  ): Promise<void> {
    const loading = await this.prisma.referenceImport.findMany({
      where: {
        sourceCode: adapter.sourceCode,
        translationStatus: 'LOADING',
        stagingPurgedAt: null,
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of loading) {
      const cleaned = await tryWithReferenceStagingLoadLock(
        row.id,
        async () => {
          const current = await this.prisma.referenceImport.findUnique({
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
          await this.prisma.referenceImport.update({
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
    expectedSource?: string,
  ): Promise<ReferencePruneImportResult> {
    const id = readReferenceImportId(importId);
    const existing = await this.prisma.referenceImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new ReferenceImportNotFoundError(id);
    }
    if (
      expectedSource !== undefined &&
      existing.sourceCode !== expectedSource
    ) {
      throw new ReferenceImportError(
        `Reference import ${id} is ${existing.sourceCode}. This prune command deletes ${expectedSource} staging rows.`,
      );
    }
    const adapter = this.registry.get(existing.sourceCode);
    const rowsDeleted = await adapter.deleteStaging(this.prisma, id);
    if (existing.stagingPurgedAt !== null && rowsDeleted === 0) {
      this.logger.log(`Reference import ${id} staging was already purged.`);
      return {
        importId: id,
        source: existing.sourceCode,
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
    const saved = await this.prisma.referenceImport.update({
      where: { id },
      data: {
        stagingPurgedAt: purgedAt,
        stagingRowCount,
      },
    });
    this.logger.log(
      `Purged ${rowsDeleted} staging rows for reference import ${id}.`,
    );
    return {
      importId: id,
      source: saved.sourceCode,
      datasetVersion: saved.datasetVersion,
      translationStatus: saved.translationStatus,
      stagingPurgedAt: (saved.stagingPurgedAt ?? purgedAt).toISOString(),
      stagingRowCount,
      alreadyPurged: false,
      rowsDeleted,
    };
  }

  private async resumeFromPathUnlocked(
    request: ReferenceImportResumeRequest,
    hooks: ImportHooks,
  ): Promise<ReferenceBulkImportResult> {
    await this.recoverInterruptedImportsUnlocked();
    const id = readReferenceImportId(request.importId);
    const existing = await this.prisma.referenceImport.findUnique({
      where: { id },
    });
    if (existing === null) {
      throw new ReferenceImportNotFoundError(id);
    }
    if (
      request.source !== undefined &&
      existing.sourceCode !== request.source
    ) {
      throw new ReferenceImportError(
        `Reference import ${id} is ${existing.sourceCode}. This resume command continues ${request.source} imports.`,
      );
    }
    this.assertResumable(existing);
    const adapter = this.registry.get(existing.sourceCode);
    const storedFiles = readCheckpointFiles(existing.checkpointFiles);
    const storedOptions = readCheckpointOptions(existing.checkpointOptions);
    if (
      request.options !== undefined &&
      !optionsMatch(storedOptions, request.options)
    ) {
      throw new ReferenceImportError(
        `Reference import ${id} was started with different options. The checkpoint was left unchanged.`,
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
    const skipRows = existing.checkpointOrdinal ?? 0;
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
        skipRows,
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
      skipRows,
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
    adapter: ReferenceSourceAdapter,
  ): Promise<void> {
    const loaded = await this.prisma.referenceImport.findMany({
      where: {
        sourceCode: adapter.sourceCode,
        translationStatus: 'LOADED',
      },
      select: { id: true },
      orderBy: { loadedAt: 'asc' },
    });
    for (const row of loaded) {
      const cleaned = await tryWithReferenceStagingLoadLock(
        row.id,
        async () => {
          const current = await this.prisma.referenceImport.findUnique({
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
          await this.prisma.referenceImport.update({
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

  private async supersedeOlderImports(source: string): Promise<void> {
    await this.prisma.referenceImport.updateMany({
      where: {
        sourceCode: source,
        resumeSupersededAt: null,
        checkpointPhase: { not: null },
        translationStatus: { in: ['FAILED', 'LOADED', 'LOADING'] },
      },
      data: { resumeSupersededAt: new Date() },
    });
  }

  private assertResumable(row: ReferenceImport): void {
    if (row.translationStatus === 'SUCCEEDED') {
      throw new ReferenceImportError(
        `Reference import ${row.id} already succeeded and cannot be resumed.`,
      );
    }
    if (
      row.translationStatus === 'LOADING' ||
      row.translationStatus === 'LOADED'
    ) {
      throw new ReferenceImportError(
        `Reference import ${row.id} is still running and cannot be resumed.`,
      );
    }
    if (row.checkpointPhase === null || row.checkpointFiles === null) {
      throw new ReferenceImportError(
        `Reference import ${row.id} has no checkpoint and cannot be resumed. Start a new import instead.`,
      );
    }
    if (row.resumeSupersededAt !== null) {
      throw new ReferenceImportError(
        `Reference import ${row.id} is no longer resumable because a newer import of ${row.sourceCode} has started.`,
      );
    }
    if (
      row.resumeExpiresAt !== null &&
      row.resumeExpiresAt.getTime() <= Date.now()
    ) {
      throw new ReferenceImportError(
        `Reference import ${row.id} can no longer be resumed because its checkpoint expired. Start a new import instead.`,
      );
    }
  }

  private async matchResumeDirectory(
    adapter: ReferenceSourceAdapter,
    directories: readonly string[],
    storedFiles: readonly ReferenceImportFileFingerprint[],
    options: ReferenceSourceOptions,
  ): Promise<string> {
    if (storedFiles.length === 0) {
      throw new ReferenceImportError(
        'Reference import checkpoint is missing file fingerprints.',
      );
    }
    let missing: string[] = [];
    for (const directory of directories) {
      let actual: ReferenceImportFileFingerprint[];
      try {
        actual = await this.fingerprintDirectory(adapter, directory, options);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'A source file is missing.';
        throw new ReferenceImportError(
          `${message} The checkpoint was left unchanged.`,
        );
      }
      missing = missingFingerprintNames(storedFiles, actual);
      if (missing.length > 0) {
        continue;
      }
      if (!fingerprintsMatch(storedFiles, actual)) {
        throw new ReferenceImportError(
          'The source files do not match the original import. Start a new import instead. The checkpoint was left unchanged.',
        );
      }
      return directory;
    }
    throw new ReferenceImportError(
      missing.length > 0
        ? `Resume is missing source file ${missing.join(', ')}. The checkpoint was left unchanged.`
        : 'The source files do not match the original import. Start a new import instead. The checkpoint was left unchanged.',
    );
  }

  private async prepareResumeStaging(input: {
    adapter: ReferenceSourceAdapter;
    importId: string;
    directory: string;
    options: ReferenceSourceOptions;
    keepStaging: boolean;
    existing: ReferenceImport;
    builder: ReferenceImportReportBuilder;
  }): Promise<void> {
    const reuse =
      input.existing.stagingPurgedAt === null &&
      (input.existing.checkpointPhase === 'writing' ||
        input.existing.checkpointPhase === 'validating');
    if (reuse) {
      const stored =
        input.adapter.countStagingGroups === undefined
          ? 1
          : await input.adapter.countStagingGroups(this.prisma, input.importId);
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
    await this.prisma.referenceImport.update({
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
      await withReferenceStagingLoadLock(input.importId, async () => {
        await input.adapter.stageFromDirectory!(
          this.prisma,
          input.importId,
          input.directory,
          input.options,
          {},
        );
        await this.prisma.referenceImport.update({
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
      throw new ReferenceImportError(prepared.reason);
    }
    const rows = input.adapter.parseFiles(prepared.files);
    await withReferenceStagingLoadLock(input.importId, async () => {
      await input.adapter.insertStaging(this.prisma, input.importId, rows);
      await this.prisma.referenceImport.update({
        where: { id: input.importId },
        data: { translationStatus: 'LOADED', loadedAt: new Date() },
      });
    });
  }

  private async fingerprintDirectory(
    adapter: ReferenceSourceAdapter,
    directory: string,
    options: ReferenceSourceOptions,
  ): Promise<ReferenceImportFileFingerprint[]> {
    const files = await listAdapterInputFiles(adapter, directory, options);
    if (files.length === 0) {
      throw new ReferenceImportError(
        `No source files were found in ${directory}.`,
      );
    }
    return fingerprintInputFiles(files);
  }

  private async saveCheckpoint(
    importId: string,
    checkpoint: {
      phase: ReferenceImportCheckpointPhase;
      file: string | null;
      ordinal: number;
      counts: ReferenceImportCheckpointCounts;
      options: ReferenceSourceOptions;
      files: ReferenceImportFileFingerprint[];
    },
  ): Promise<void> {
    await this.prisma.referenceImport.update({
      where: { id: importId },
      data: checkpointWriteData(checkpoint),
    });
  }

  private async openCheckpointSession(
    importId: string,
    directory: string,
    adapter: ReferenceSourceAdapter,
    options: ReferenceSourceOptions,
  ): Promise<CheckpointSession> {
    const files = await this.fingerprintDirectory(adapter, directory, options);
    return {
      importId,
      files,
      options,
      skipRows: 0,
      counts: emptyCheckpointCounts(),
    };
  }

  private async runAfterImport(
    source: string,
    succeeded: boolean,
  ): Promise<void> {
    const adapter = this.registry.has(source)
      ? this.registry.get(source)
      : null;
    if (adapter === null || !this.writers.has(adapter.domain)) {
      return;
    }
    const writer = this.writers.get(adapter.domain);
    if (writer.afterImport === undefined) {
      return;
    }
    try {
      await writer.afterImport({
        importId: '',
        sourceCode: source,
        domain: adapter.domain,
        succeeded,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Domain after-import hook failed.';
      this.logger.error(`After-import hook for ${source} failed: ${message}`);
    }
  }

  /**
   * Remove staging older than 7 days for every registered adapter.
   * Running imports and imports that still hold the staging lock are skipped.
   * Import summaries and normalized rows stay.
   */
  async pruneExpiredStaging(): Promise<ReferencePruneResult> {
    return withReferenceImportRunLock(() => this.pruneExpiredStagingUnlocked());
  }

  private async pruneExpiredStagingUnlocked(): Promise<ReferencePruneResult> {
    const cutoff = new Date(Date.now() - REFERENCE_IMPORT_RESUME_TTL_MS);
    const imports: ReferencePruneImportResult[] = [];
    for (const source of this.registry.sources()) {
      const adapter = this.registry.get(source);
      const pending = await this.prisma.referenceImport.findMany({
        where: {
          sourceCode: adapter.sourceCode,
          stagingPurgedAt: null,
          loadedAt: { lt: cutoff },
        },
        select: { id: true, translationStatus: true },
        orderBy: { loadedAt: 'asc' },
      });
      for (const row of pending) {
        if (
          row.translationStatus === 'LOADING' ||
          row.translationStatus === 'LOADED'
        ) {
          continue;
        }
        const purged = await tryWithReferenceStagingLoadLock(row.id, async () =>
          this.purgeImportUnlocked(row.id, adapter.sourceCode),
        );
        if (purged !== undefined) {
          imports.push(purged);
        }
      }
    }
    const purgedRowCount = imports.reduce(
      (sum, row) => sum + row.rowsDeleted,
      0,
    );
    return {
      imports,
      purgedImportCount: imports.filter((row) => !row.alreadyPurged).length,
      purgedRowCount,
    };
  }

  private async report(
    progress: ReferenceImportProgress,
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
    const counters = formatReferenceProgressCounters(next);
    this.logger.log(
      counters === null ? next.stageLabel : `${next.stageLabel}: ${counters}`,
    );
    await hooks.onProgress?.(next);
  }
}

export function readReferenceDatasetVersion(value: string): string {
  return readDatasetVersion(value);
}

export function readReferenceImportId(value: string): string {
  return readImportId(value);
}

function readDatasetVersion(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > VERSION_MAX ||
    hasControlCharacter(trimmed)
  ) {
    throw new ReferenceImportError(
      'Dataset version must be 1 to 200 characters without control characters.',
    );
  }
  return trimmed;
}

function readImportId(value: string): string {
  if (!IMPORT_ID.test(value)) {
    throw new ReferenceImportError('Reference import id must be a UUID.');
  }
  return value.toLowerCase();
}

function toImportRecord(row: ReferenceImport): ReferenceImportRecord {
  if (
    row.translationStatus !== 'LOADING' &&
    row.translationStatus !== 'LOADED' &&
    row.translationStatus !== 'SUCCEEDED' &&
    row.translationStatus !== 'FAILED'
  ) {
    throw new ReferenceImportError(
      `Reference import ${row.id} has an unknown translation status.`,
    );
  }
  return {
    id: row.id,
    source: row.sourceCode,
    datasetVersion: row.datasetVersion,
    loadedAt: row.loadedAt,
    translationStatus: row.translationStatus,
    translatedAt: row.translatedAt,
    errorMessage: row.errorMessage,
    errorDetails: row.errorDetails,
    stagingPurgedAt: row.stagingPurgedAt,
    entityCounts: readEntityCounts(row.entityCounts),
    totalImportedCount: row.totalImportedCount,
    sourceCode: row.sourceCode,
    domain: row.domain,
    stagingRowCount: row.stagingRowCount,
    report: readStoredReport(row.report),
    resumable: isImportResumable(row),
    checkpointPhase: row.checkpointPhase,
    checkpointOrdinal: row.checkpointOrdinal,
    resumeExpiresAt: row.resumeExpiresAt,
  };
}

function isImportResumable(row: ReferenceImport): boolean {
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
  adapter: ReferenceSourceAdapter,
  error: unknown,
  report: ReferenceImportReport,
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
    await prisma.referenceImport.update({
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
    throw new ReferenceImportError(
      `${message} The incomplete staging load could not be marked failed: ${cleanupMessage}`,
    );
  }
}

async function markFailed(
  prisma: PrismaService,
  importId: string,
  displayName: string,
  error: unknown,
  report: ReferenceImportReport,
): Promise<void> {
  const message =
    error instanceof Error
      ? error.message
      : `${displayName} translation failed.`;
  try {
    await prisma.referenceImport.update({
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
    throw new ReferenceImportError(
      `${message} The import record could not be marked failed: ${updateMessage}`,
    );
  }
}

const REFERENCE_WRITE_GROUP = 250;

function planSize(writer: DomainTranslationWriter, plan: unknown): number {
  return writer.planSize?.(plan) ?? 1;
}

function mergeEntityCounts(
  base: Record<string, number>,
  delta: Record<string, number>,
): Record<string, number> {
  const next = { ...base };
  for (const [key, value] of Object.entries(delta)) {
    next[key] = (next[key] ?? 0) + value;
  }
  return next;
}

function summarizeWrite(
  writer: DomainTranslationWriter,
  plan: unknown,
  state: DomainWriterState,
  written: number,
  entityCounts: Record<string, number>,
): DomainImportSummary {
  if (writer.summarizeImport !== undefined) {
    return writer.summarizeImport(state);
  }
  if (plan !== undefined && writer.summarizePlan !== undefined) {
    return writer.summarizePlan(plan, state);
  }
  return {
    entityCounts,
    totalImportedCount: written,
  };
}

function assertPlanSource(
  plan: unknown,
  adapter: ReferenceSourceAdapter,
): void {
  if (
    typeof plan === 'object' &&
    plan !== null &&
    'source' in plan &&
    typeof plan.source === 'string' &&
    plan.source !== adapter.sourceCode
  ) {
    throw new ReferenceImportError(
      `${adapter.displayName} translation wrote catalog source ${plan.source}.`,
    );
  }
}

function applyWriteCounts(
  report: ReferenceImportReportBuilder,
  result: {
    imported: Record<string, number>;
    updated: Record<string, number>;
  },
): void {
  for (const [entityType, count] of Object.entries(result.imported)) {
    report.addImported(entityType, count);
  }
  for (const [entityType, count] of Object.entries(result.updated)) {
    report.addUpdated(entityType, count);
  }
}

function readEntityCounts(
  value: Prisma.JsonValue | null,
): Record<string, number> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const counts: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'number') {
      counts[key] = entry;
    }
  }
  return counts;
}

async function licenseSnapshotFor(
  prisma: PrismaService,
  adapter: ReferenceSourceAdapter,
): Promise<Prisma.InputJsonValue> {
  const descriptor = adapter.sourceDescriptor;
  const saved = await prisma.dataSource.upsert({
    where: { code: descriptor.code },
    create: {
      code: descriptor.code,
      domain: descriptor.domain,
      displayName: descriptor.displayName,
      datasetUrl: descriptor.datasetUrl ?? null,
      licenseName: descriptor.licenseName ?? null,
      licenseUrl: descriptor.licenseUrl ?? null,
      extraLicenseName: descriptor.extraLicenseName ?? null,
      extraLicenseUrl: descriptor.extraLicenseUrl ?? null,
      attributionText: descriptor.attributionText,
      redistributionPolicy: descriptor.redistributionPolicy,
      notes: descriptor.notes ?? null,
      defaultPriority: descriptor.defaultPriority,
    },
    update: {
      displayName: descriptor.displayName,
      attributionText: descriptor.attributionText,
      redistributionPolicy: descriptor.redistributionPolicy,
    },
  });
  return licenseSnapshotFrom(saved) as unknown as Prisma.InputJsonValue;
}

function importProgress(input: {
  phase: ReferenceImportProgressPhase;
  datasetIndex: number;
  datasetCount: number;
  importId: string | null;
  counters?: ReferenceStreamCounters;
  previousPercent?: number;
}): ReferenceImportProgress {
  const stage =
    input.counters === undefined
      ? importPhaseProgress(input.phase)
      : importPhaseProgressWithCounters(
          input.phase,
          input.counters,
          input.previousPercent ?? 0,
        );
  const counters = formatReferenceProgressCounters(input.counters ?? {});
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

function asJson(report: ReferenceImportReport): Prisma.InputJsonValue {
  return report as unknown as Prisma.InputJsonValue;
}

function readStoredReport(
  value: Prisma.JsonValue | null,
): ReferenceImportReport | null {
  if (value === null) {
    return null;
  }
  try {
    return parseReferenceImportReport(value, 'reference-import-report', 200);
  } catch {
    return null;
  }
}

async function saveReport(
  prisma: PrismaService,
  importId: string,
  report: ReferenceImportReport,
): Promise<void> {
  await prisma.referenceImport.update({
    where: { id: importId },
    data: { report: asJson(report) },
  });
}

function restoreBuilder(
  value: Prisma.JsonValue | null,
): ReferenceImportReportBuilder {
  const builder = new ReferenceImportReportBuilder();
  const stored = readStoredReport(value);
  if (stored !== null) {
    builder.restore(stored);
  }
  return builder;
}

function wrapRunError(
  error: unknown,
  importId: string | null,
  report: ReferenceImportReport | null,
): ReferenceImportRunError {
  if (error instanceof ReferenceImportRunError) {
    return error;
  }
  const message =
    error instanceof Error ? error.message : 'Reference import failed.';
  return new ReferenceImportRunError(message, importId, report);
}
