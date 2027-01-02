import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type { DataSourceDescriptor } from '../reference-data.types.js';
import type {
  ReferenceAdapterFailure,
  ReferenceAdapterInspection,
} from './reference-import-report.js';

export type ReferenceSqlClient = PrismaClient | Prisma.TransactionClient;

/** Relational sources join files. Independent-record sources are one item per row. */
export type ReferenceImportMode = 'relational' | 'independent';

export interface ReferenceStreamCounters {
  processedRows: number;
  processedBytes: number;
  totalBytes: number | null;
}

export interface ReferenceStreamHooks {
  onProgress?: (counters: ReferenceStreamCounters) => void | Promise<void>;
}

export interface ReferenceIndependentBatch {
  readonly batchId: string;
  readonly rows: unknown;
  readonly counters: ReferenceStreamCounters;
}

/**
 * Source-specific import options. The core does not inspect them.
 */
export type ReferenceSourceOptions = Readonly<Record<string, unknown>>;

export interface ReferencePreparedDataset {
  files: unknown;
  /** Extra counts the source wrapper may copy onto its result. */
  meta?: Readonly<Record<string, string | number | boolean | null>>;
}

export interface ReferenceSkippedDataset {
  skipped: true;
  reason: string;
}

export type ReferencePrepareResult =
  ReferencePreparedDataset | ReferenceSkippedDataset;

export function isSkippedDataset(
  value: ReferencePrepareResult,
): value is ReferenceSkippedDataset {
  return 'skipped' in value && value.skipped === true;
}

/**
 * One reference-data source. Staging stays in that source's own shape.
 * Translation is plain code that returns a domain plan.
 */
export interface ReferenceSourceAdapter<TPlan = unknown> {
  readonly sourceCode: string;
  readonly sourceDescriptor: DataSourceDescriptor;
  readonly domain: string;
  readonly displayName: string;
  readonly entityTypes: readonly string[];
  readonly transformationVersion: string;

  discoverDirectories(path: string): Promise<string[]>;
  readFiles(directory: string): Promise<unknown>;
  prepareFiles(
    directory: string,
    files: unknown,
    options: ReferenceSourceOptions,
  ): ReferencePrepareResult;
  parseFiles(files: unknown): unknown;
  insertStaging(
    db: ReferenceSqlClient,
    importId: string,
    rows: unknown,
  ): Promise<void>;
  deleteStaging(db: ReferenceSqlClient, importId: string): Promise<number>;
  readStaging(db: ReferenceSqlClient, importId: string): Promise<unknown>;
  translate(staging: unknown, options: ReferenceSourceOptions): TPlan;
  countSourceRows(files: unknown): Record<string, number>;
  countStagingRows(rows: unknown): Record<string, number>;
  inspectPrepared(
    originalFiles: unknown,
    preparedFiles: unknown,
    options: ReferenceSourceOptions,
  ): ReferenceAdapterInspection;
  inspectTranslation(
    staging: unknown,
    options: ReferenceSourceOptions,
  ): ReferenceAdapterInspection;
  classifyFailure(error: unknown): ReferenceAdapterFailure | null;

  /**
   * When set, `importFromPath` uses the shared streaming core.
   * In-memory `loadStaging` still uses readFiles / parseFiles.
   */
  readonly importMode?: ReferenceImportMode;

  inspectDirectory?(
    directory: string,
    options: ReferenceSourceOptions,
  ): Promise<ReferencePrepareResult>;

  stageFromDirectory?(
    db: ReferenceSqlClient,
    importId: string,
    directory: string,
    options: ReferenceSourceOptions,
    hooks: ReferenceStreamHooks,
  ): Promise<
    | ReferenceStreamCounters
    | {
        counters: ReferenceStreamCounters;
        inspection: ReferenceAdapterInspection;
      }
  >;

  loadLookups?(db: ReferenceSqlClient, importId: string): Promise<unknown>;

  countStagingGroups?(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<number>;

  readStagingGroup?(
    db: ReferenceSqlClient,
    importId: string,
    offset: number,
    limit: number,
  ): Promise<unknown>;

  translateGroup?(
    group: unknown,
    lookups: unknown,
    options: ReferenceSourceOptions,
  ): TPlan;

  validateStaging?(
    db: ReferenceSqlClient,
    importId: string,
    options: ReferenceSourceOptions,
  ): Promise<void>;

  streamIndependentBatches?(
    directory: string,
    options: ReferenceSourceOptions,
  ): AsyncIterable<ReferenceIndependentBatch>;

  stageIndependentBatch?(
    db: ReferenceSqlClient,
    importId: string,
    batch: ReferenceIndependentBatch,
  ): Promise<void>;

  translateIndependentBatch?(
    batch: ReferenceIndependentBatch,
    options: ReferenceSourceOptions,
  ): TPlan;

  deleteIndependentBatch?(
    db: ReferenceSqlClient,
    importId: string,
    batch: ReferenceIndependentBatch,
  ): Promise<void>;

  countDirectoryRows?(directory: string): Promise<Record<string, number>>;

  countStoredStagingRows?(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<Record<string, number>>;

  inspectStoredStaging?(
    db: ReferenceSqlClient,
    importId: string,
    options: ReferenceSourceOptions,
  ): Promise<ReferenceAdapterInspection>;

  /**
   * Files whose SHA-256 fingerprints are stored on the import checkpoint.
   * Resume rereads these files. Gzip files are hashed as stored on disk.
   */
  listInputFiles?(
    directory: string,
    options: ReferenceSourceOptions,
  ): Promise<Array<{ name: string; path: string }>>;
}

export function adapterUsesStreaming(adapter: ReferenceSourceAdapter): boolean {
  return (
    adapter.importMode === 'relational' || adapter.importMode === 'independent'
  );
}
