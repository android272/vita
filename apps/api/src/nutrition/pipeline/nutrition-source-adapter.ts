import type {
  NutritionImportEntityType,
  NutritionImportSource,
} from '@vita/types';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type {
  CatalogImportFoodSource,
  CatalogTranslationPlan,
  PlannedNutrient,
} from '../catalog-plan.js';
import type {
  NutritionAdapterFailure,
  NutritionAdapterInspection,
} from './nutrition-import-report.js';

export type NutritionSqlClient = PrismaClient | Prisma.TransactionClient;

/** Relational sources join files. Independent-record sources are one item per row. */
export type NutritionImportMode = 'relational' | 'independent';

export interface NutritionStreamCounters {
  processedRows: number;
  processedBytes: number;
  totalBytes: number | null;
}

export interface NutritionStreamHooks {
  onProgress?: (counters: NutritionStreamCounters) => void | Promise<void>;
}

export interface NutritionIndependentBatch {
  readonly batchId: string;
  readonly rows: unknown;
  readonly counters: NutritionStreamCounters;
}

/**
 * Source-specific import options. USDA uses `includeBranded`.
 * Other sources declare their own fields. The core does not inspect them.
 */
export type NutritionSourceOptions = Readonly<Record<string, unknown>>;

export interface NutritionPreparedDataset {
  files: unknown;
  /** Extra counts the source wrapper may copy onto its result. */
  meta?: Readonly<Record<string, string | number | boolean | null>>;
}

export interface NutritionSkippedDataset {
  skipped: true;
  reason: string;
}

export type NutritionPrepareResult =
  NutritionPreparedDataset | NutritionSkippedDataset;

export function isSkippedDataset(
  value: NutritionPrepareResult,
): value is NutritionSkippedDataset {
  return 'skipped' in value && value.skipped === true;
}

/**
 * One nutrition source. Staging stays in that source's own shape.
 * Translation is plain code that returns the shared catalog plan.
 */
export interface NutritionSourceAdapter {
  readonly importSource: NutritionImportSource;
  readonly catalogSource: CatalogImportFoodSource;
  readonly displayName: string;

  discoverDirectories(path: string): Promise<string[]>;
  readFiles(directory: string): Promise<unknown>;
  prepareFiles(
    directory: string,
    files: unknown,
    options: NutritionSourceOptions,
  ): NutritionPrepareResult;
  parseFiles(files: unknown): unknown;
  insertStaging(
    db: NutritionSqlClient,
    importId: string,
    rows: unknown,
  ): Promise<void>;
  deleteStaging(db: NutritionSqlClient, importId: string): Promise<number>;
  readStaging(db: NutritionSqlClient, importId: string): Promise<unknown>;
  translate(
    staging: unknown,
    options: NutritionSourceOptions,
  ): CatalogTranslationPlan;
  countSourceRows(files: unknown): Record<NutritionImportEntityType, number>;
  countStagingRows(rows: unknown): Record<NutritionImportEntityType, number>;
  inspectPrepared(
    originalFiles: unknown,
    preparedFiles: unknown,
    options: NutritionSourceOptions,
  ): NutritionAdapterInspection;
  inspectTranslation(
    staging: unknown,
    options: NutritionSourceOptions,
  ): NutritionAdapterInspection;
  classifyFailure(error: unknown): NutritionAdapterFailure | null;

  /**
   * When set, `importFromPath` uses the shared streaming core.
   * In-memory `loadStaging` still uses readFiles / parseFiles.
   */
  readonly importMode?: NutritionImportMode;

  inspectDirectory?(
    directory: string,
    options: NutritionSourceOptions,
  ): Promise<NutritionPrepareResult>;

  stageFromDirectory?(
    db: NutritionSqlClient,
    importId: string,
    directory: string,
    options: NutritionSourceOptions,
    hooks: NutritionStreamHooks,
  ): Promise<
    | NutritionStreamCounters
    | {
        counters: NutritionStreamCounters;
        inspection: NutritionAdapterInspection;
      }
  >;

  loadLookups?(db: NutritionSqlClient, importId: string): Promise<unknown>;

  countStagingFoods?(db: NutritionSqlClient, importId: string): Promise<number>;

  readStagingGroup?(
    db: NutritionSqlClient,
    importId: string,
    offset: number,
    limit: number,
  ): Promise<unknown>;

  translateGroup?(
    group: unknown,
    lookups: unknown,
    options: NutritionSourceOptions,
    nutrientPlans: Map<string, PlannedNutrient>,
  ): CatalogTranslationPlan;

  validateStaging?(
    db: NutritionSqlClient,
    importId: string,
    options: NutritionSourceOptions,
  ): Promise<void>;

  finishNutrients?(
    nutrientPlans: Map<string, PlannedNutrient>,
  ): PlannedNutrient[];

  streamIndependentBatches?(
    directory: string,
    options: NutritionSourceOptions,
  ): AsyncIterable<NutritionIndependentBatch>;

  stageIndependentBatch?(
    db: NutritionSqlClient,
    importId: string,
    batch: NutritionIndependentBatch,
  ): Promise<void>;

  translateIndependentBatch?(
    batch: NutritionIndependentBatch,
    options: NutritionSourceOptions,
  ): CatalogTranslationPlan;

  deleteIndependentBatch?(
    db: NutritionSqlClient,
    importId: string,
    batch: NutritionIndependentBatch,
  ): Promise<void>;

  countDirectoryRows?(
    directory: string,
  ): Promise<Record<NutritionImportEntityType, number>>;

  countStoredStagingRows?(
    db: NutritionSqlClient,
    importId: string,
  ): Promise<Record<NutritionImportEntityType, number>>;

  inspectStoredStaging?(
    db: NutritionSqlClient,
    importId: string,
    options: NutritionSourceOptions,
  ): Promise<NutritionAdapterInspection>;

  /**
   * Files whose SHA-256 fingerprints are stored on the import checkpoint.
   * Resume rereads these files. Gzip files are hashed as stored on disk.
   */
  listInputFiles?(
    directory: string,
    options: NutritionSourceOptions,
  ): Promise<Array<{ name: string; path: string }>>;
}

export function adapterUsesStreaming(adapter: NutritionSourceAdapter): boolean {
  return (
    adapter.importMode === 'relational' || adapter.importMode === 'independent'
  );
}
