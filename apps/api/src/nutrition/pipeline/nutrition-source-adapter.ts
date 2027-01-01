import type {
  NutritionImportEntityType,
  NutritionImportSource,
} from '@vita/types';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type {
  CatalogImportFoodSource,
  CatalogTranslationPlan,
} from '../catalog-plan.js';
import type {
  NutritionAdapterFailure,
  NutritionAdapterInspection,
} from './nutrition-import-report.js';

export type NutritionSqlClient = PrismaClient | Prisma.TransactionClient;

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
}
