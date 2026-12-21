import type {
  UsdaBulkImportResult,
  UsdaDatasetImportResult,
  UsdaImportPhase,
  UsdaImportProgress,
  UsdaSkippedDataset,
} from '../nutrition/usda-bulk-import.service.js';

export const USDA_IMPORT_QUEUE_NAME = 'nutrition-import';
export const USDA_IMPORT_JOB_NAME = 'usda-fdc';

const PHASES: readonly UsdaImportPhase[] = [
  'discover',
  'read',
  'stage',
  'translate',
  'purge',
  'complete',
];

export interface UsdaImportJobData {
  path: string;
  datasetVersion: string;
  includeBranded: boolean;
  keepStaging: boolean;
  requestedByUserId: string;
  activeHouseholdId: string | null;
}

export class UsdaImportJobNotFoundError extends Error {
  constructor(jobId: string) {
    super(`USDA import job ${jobId} was not found.`);
    this.name = 'UsdaImportJobNotFoundError';
  }
}

export class UsdaImportUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsdaImportUnavailableError';
  }
}

export function parseUsdaImportJobData(value: unknown): UsdaImportJobData {
  const record = requireRecord(
    value,
    'USDA import job payload must be an object.',
  );
  return {
    path: requireString(
      record,
      'path',
      'USDA import job path must be a string.',
    ),
    datasetVersion: requireString(
      record,
      'datasetVersion',
      'USDA import job datasetVersion must be a string.',
    ),
    includeBranded: requireBoolean(
      record,
      'includeBranded',
      'USDA import job includeBranded must be true or false.',
    ),
    keepStaging: requireBoolean(
      record,
      'keepStaging',
      'USDA import job keepStaging must be true or false.',
    ),
    requestedByUserId: requireString(
      record,
      'requestedByUserId',
      'USDA import job requestedByUserId must be a string.',
    ),
    activeHouseholdId: requireNullableString(
      record,
      'activeHouseholdId',
      'USDA import job activeHouseholdId must be a string or null.',
    ),
  };
}

export function parseUsdaImportProgress(
  value: unknown,
): UsdaImportProgress | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const phase = record.phase;
  if (typeof phase !== 'string' || !PHASES.includes(phase as UsdaImportPhase)) {
    return null;
  }
  if (
    typeof record.message !== 'string' ||
    typeof record.datasetIndex !== 'number' ||
    typeof record.datasetCount !== 'number' ||
    !(record.importId === null || typeof record.importId === 'string')
  ) {
    return null;
  }
  return {
    phase: phase as UsdaImportPhase,
    message: record.message,
    datasetIndex: record.datasetIndex,
    datasetCount: record.datasetCount,
    importId: record.importId,
  };
}

export function parseUsdaBulkImportResult(
  value: unknown,
): UsdaBulkImportResult {
  const record = requireRecord(
    value,
    'USDA import job returned an unexpected result.',
  );
  if (
    !Array.isArray(record.datasets) ||
    !Array.isArray(record.skippedDirectories)
  ) {
    throw new Error('USDA import job returned an unexpected result.');
  }
  return {
    datasets: record.datasets.map(parseDatasetResult),
    skippedDirectories: record.skippedDirectories.map(parseSkipped),
  };
}

function parseDatasetResult(value: unknown): UsdaDatasetImportResult {
  const record = requireRecord(
    value,
    'USDA import job returned an unexpected dataset result.',
  );
  return {
    directory: requireString(
      record,
      'directory',
      'USDA import dataset directory must be a string.',
    ),
    importId: requireString(
      record,
      'importId',
      'USDA import dataset importId must be a string.',
    ),
    datasetVersion: requireString(
      record,
      'datasetVersion',
      'USDA import dataset version must be a string.',
    ),
    foodCount: requireCount(record, 'foodCount'),
    nutrientCount: requireCount(record, 'nutrientCount'),
    portionCount: requireCount(record, 'portionCount'),
    stagingPurgedAt: requireNullableString(
      record,
      'stagingPurgedAt',
      'USDA import stagingPurgedAt must be a string or null.',
    ),
    stagingRowCount: requireNullableCount(record, 'stagingRowCount'),
    includeBranded: requireBoolean(
      record,
      'includeBranded',
      'USDA import includeBranded must be true or false.',
    ),
    keepStaging: requireBoolean(
      record,
      'keepStaging',
      'USDA import keepStaging must be true or false.',
    ),
    skippedBrandedFoods: requireCount(record, 'skippedBrandedFoods'),
  };
}

function parseSkipped(value: unknown): UsdaSkippedDataset {
  const record = requireRecord(
    value,
    'USDA import job returned an unexpected skipped dataset.',
  );
  return {
    directory: requireString(
      record,
      'directory',
      'USDA import skipped directory must be a string.',
    ),
    reason: requireString(
      record,
      'reason',
      'USDA import skipped reason must be a string.',
    ),
  };
}

function requireRecord(
  value: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(message);
  }
  return value as Record<string, unknown>;
}

function requireString(
  record: Record<string, unknown>,
  key: string,
  message: string,
): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw new Error(message);
  }
  return value;
}

function requireNullableString(
  record: Record<string, unknown>,
  key: string,
  message: string,
): string | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new Error(message);
  }
  return value;
}

function requireBoolean(
  record: Record<string, unknown>,
  key: string,
  message: string,
): boolean {
  const value = record[key];
  if (typeof value !== 'boolean') {
    throw new Error(message);
  }
  return value;
}

function requireCount(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`USDA import ${key} must be a non-negative integer.`);
  }
  return value;
}

function requireNullableCount(
  record: Record<string, unknown>,
  key: string,
): number | null {
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(
      `USDA import ${key} must be a non-negative integer or null.`,
    );
  }
  return value;
}
