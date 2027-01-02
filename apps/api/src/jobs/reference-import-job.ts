import { parseReferenceImportReport } from '@vita/core';
import type {
  UsdaBulkImportResult,
  UsdaDatasetImportResult,
  UsdaImportPhase,
  UsdaImportProgress,
  UsdaSkippedDataset,
} from '../nutrition/usda-bulk-import.service.js';
import {
  acquirePhaseProgress,
  importPhaseProgress,
  readProgressPercent,
  readStageLabel,
} from '../nutrition/usda-progress.js';

export const REFERENCE_IMPORT_QUEUE_NAME = 'reference-import';
export const USDA_IMPORT_JOB_NAME = 'usda-fdc';
export const USDA_ACQUIRE_JOB_NAME = 'usda-fdc-acquire';
export const CNF_IMPORT_JOB_NAME = 'cnf';
export const CNF_ACQUIRE_JOB_NAME = 'cnf-acquire';

const PHASES: readonly UsdaImportPhase[] = [
  'discover',
  'read',
  'stage',
  'translate',
  'purge',
  'complete',
];

const ACQUIRE_PHASES = [
  'queued',
  'downloading',
  'extracting',
  'importing',
  'completed',
  'failed',
] as const;

export interface UsdaImportJobData {
  sourceCode: string;
  domain: string;
  path: string;
  datasetVersion: string;
  includeBranded: boolean;
  keepStaging: boolean;
  requestedByUserId: string;
  activeHouseholdId: string | null;
  resumeImportId?: string | null;
}

export interface UsdaAcquireJobData {
  sourceCode: string;
  domain: string;
  source: 'download' | 'upload';
  datasetId: string;
  datasetVersion: string;
  downloadUrl: string | null;
  zipPath: string | null;
  workDir: string;
  includeBranded: boolean;
  keepStaging: boolean;
  requestedByUserId: string;
  activeHouseholdId: string | null;
  batchId: string;
  datasetIndex: number;
  datasetCount: number;
  resumeImportId?: string | null;
}

export interface CnfImportJobData {
  sourceCode: string;
  domain: string;
  path: string;
  datasetVersion: string;
  keepStaging: boolean;
  requestedByUserId: string;
  activeHouseholdId: string | null;
}

export interface CnfAcquireJobData {
  sourceCode: string;
  domain: string;
  source: 'download' | 'upload';
  datasetId: string;
  datasetVersion: string;
  downloadUrl: string | null;
  zipPath: string | null;
  workDir: string;
  keepStaging: boolean;
  requestedByUserId: string;
  activeHouseholdId: string | null;
  batchId: string;
  datasetIndex: number;
  datasetCount: number;
}

export type UsdaQueueJobData =
  UsdaImportJobData | UsdaAcquireJobData | CnfImportJobData | CnfAcquireJobData;

export interface UsdaAcquireProgress {
  phase: (typeof ACQUIRE_PHASES)[number];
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
    sourceCode: requireString(
      record,
      'sourceCode',
      'USDA import job sourceCode must be a string.',
    ),
    domain: requireString(
      record,
      'domain',
      'USDA import job domain must be a string.',
    ),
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
    resumeImportId:
      record.resumeImportId === undefined || record.resumeImportId === null
        ? null
        : requireString(
            record,
            'resumeImportId',
            'USDA import job resumeImportId must be a string.',
          ),
  };
}

export function parseCnfImportJobData(value: unknown): CnfImportJobData {
  const record = requireRecord(
    value,
    'CNF import job payload must be an object.',
  );
  return {
    sourceCode: requireString(
      record,
      'sourceCode',
      'CNF import job sourceCode must be a string.',
    ),
    domain: requireString(
      record,
      'domain',
      'CNF import job domain must be a string.',
    ),
    path: requireString(
      record,
      'path',
      'CNF import job path must be a string.',
    ),
    datasetVersion: requireString(
      record,
      'datasetVersion',
      'CNF import job datasetVersion must be a string.',
    ),
    keepStaging: requireBoolean(
      record,
      'keepStaging',
      'CNF import job keepStaging must be true or false.',
    ),
    requestedByUserId: requireString(
      record,
      'requestedByUserId',
      'CNF import job requestedByUserId must be a string.',
    ),
    activeHouseholdId: requireNullableString(
      record,
      'activeHouseholdId',
      'CNF import job activeHouseholdId must be a string or null.',
    ),
  };
}

export function parseCnfAcquireJobData(value: unknown): CnfAcquireJobData {
  const record = requireRecord(
    value,
    'CNF acquire job payload must be an object.',
  );
  const source = requireString(
    record,
    'source',
    'CNF acquire job source must be a string.',
  );
  if (source !== 'download' && source !== 'upload') {
    throw new Error('CNF acquire job source must be download or upload.');
  }
  return {
    sourceCode: requireString(
      record,
      'sourceCode',
      'CNF acquire job sourceCode must be a string.',
    ),
    domain: requireString(
      record,
      'domain',
      'CNF acquire job domain must be a string.',
    ),
    source,
    datasetId: requireString(
      record,
      'datasetId',
      'CNF acquire job datasetId must be a string.',
    ),
    datasetVersion: requireString(
      record,
      'datasetVersion',
      'CNF acquire job datasetVersion must be a string.',
    ),
    downloadUrl: requireNullableString(
      record,
      'downloadUrl',
      'CNF acquire job downloadUrl must be a string or null.',
    ),
    zipPath: requireNullableString(
      record,
      'zipPath',
      'CNF acquire job zipPath must be a string or null.',
    ),
    workDir: requireString(
      record,
      'workDir',
      'CNF acquire job workDir must be a string.',
    ),
    keepStaging: requireBoolean(
      record,
      'keepStaging',
      'CNF acquire job keepStaging must be true or false.',
    ),
    requestedByUserId: requireString(
      record,
      'requestedByUserId',
      'CNF acquire job requestedByUserId must be a string.',
    ),
    activeHouseholdId: requireNullableString(
      record,
      'activeHouseholdId',
      'CNF acquire job activeHouseholdId must be a string or null.',
    ),
    batchId: requireString(
      record,
      'batchId',
      'CNF acquire job batchId must be a string.',
    ),
    datasetIndex: requireCount(record, 'datasetIndex'),
    datasetCount: requireCount(record, 'datasetCount'),
  };
}

export function parseUsdaAcquireJobData(value: unknown): UsdaAcquireJobData {
  const record = requireRecord(
    value,
    'USDA acquire job payload must be an object.',
  );
  const source = requireString(
    record,
    'source',
    'USDA acquire job source must be a string.',
  );
  if (source !== 'download' && source !== 'upload') {
    throw new Error('USDA acquire job source must be download or upload.');
  }
  return {
    sourceCode: requireString(
      record,
      'sourceCode',
      'USDA acquire job sourceCode must be a string.',
    ),
    domain: requireString(
      record,
      'domain',
      'USDA acquire job domain must be a string.',
    ),
    source,
    datasetId: requireString(
      record,
      'datasetId',
      'USDA acquire job datasetId must be a string.',
    ),
    datasetVersion: requireString(
      record,
      'datasetVersion',
      'USDA acquire job datasetVersion must be a string.',
    ),
    downloadUrl: requireNullableString(
      record,
      'downloadUrl',
      'USDA acquire job downloadUrl must be a string or null.',
    ),
    zipPath: requireNullableString(
      record,
      'zipPath',
      'USDA acquire job zipPath must be a string or null.',
    ),
    workDir: requireString(
      record,
      'workDir',
      'USDA acquire job workDir must be a string.',
    ),
    includeBranded: requireBoolean(
      record,
      'includeBranded',
      'USDA acquire job includeBranded must be true or false.',
    ),
    keepStaging: requireBoolean(
      record,
      'keepStaging',
      'USDA acquire job keepStaging must be true or false.',
    ),
    requestedByUserId: requireString(
      record,
      'requestedByUserId',
      'USDA acquire job requestedByUserId must be a string.',
    ),
    activeHouseholdId: requireNullableString(
      record,
      'activeHouseholdId',
      'USDA acquire job activeHouseholdId must be a string or null.',
    ),
    batchId: requireString(
      record,
      'batchId',
      'USDA acquire job batchId must be a string.',
    ),
    datasetIndex: requireCount(record, 'datasetIndex'),
    datasetCount: requireCount(record, 'datasetCount'),
    resumeImportId:
      record.resumeImportId === undefined || record.resumeImportId === null
        ? null
        : requireString(
            record,
            'resumeImportId',
            'USDA acquire job resumeImportId must be a string.',
          ),
  };
}

export function parseUsdaImportProgress(
  value: unknown,
): UsdaImportProgress | UsdaAcquireProgress | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const phase = record.phase;
  if (typeof phase !== 'string') {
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
  if (PHASES.includes(phase as UsdaImportPhase)) {
    const importPhase = phase as UsdaImportPhase;
    const stage = importPhaseProgress(importPhase);
    return {
      phase: importPhase,
      message: readStageLabel(record.stageLabel) ?? stage.stageLabel,
      datasetIndex: record.datasetIndex,
      datasetCount: record.datasetCount,
      importId: record.importId,
      progressPercent:
        readProgressPercent(record.progressPercent) ?? stage.progressPercent,
      stageLabel: readStageLabel(record.stageLabel) ?? stage.stageLabel,
      processedRows: readOptionalCount(record.processedRows),
      processedBytes: readOptionalCount(record.processedBytes),
      totalBytes:
        record.totalBytes === null
          ? null
          : readOptionalCount(record.totalBytes),
    };
  }
  if (
    ACQUIRE_PHASES.includes(phase as UsdaAcquireProgress['phase']) &&
    typeof record.datasetId === 'string'
  ) {
    const acquirePhase = phase as UsdaAcquireProgress['phase'];
    const stage = acquirePhaseProgress(acquirePhase);
    const stageLabel =
      readStageLabel(record.stageLabel) ??
      (acquirePhase === 'failed' ? 'Failed' : stage.stageLabel);
    return {
      phase: acquirePhase,
      message: stageLabel,
      datasetId: record.datasetId,
      datasetIndex: record.datasetIndex,
      datasetCount: record.datasetCount,
      importId: record.importId,
      progressPercent:
        readProgressPercent(record.progressPercent) ??
        (acquirePhase === 'failed' ? 0 : stage.progressPercent),
      stageLabel,
      processedRows: readOptionalCount(record.processedRows),
      processedBytes: readOptionalCount(record.processedBytes),
      totalBytes:
        record.totalBytes === null
          ? null
          : readOptionalCount(record.totalBytes),
    };
  }
  return null;
}

function readOptionalCount(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    return undefined;
  }
  return value;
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

export interface NutritionQueueDatasetResult {
  directory: string;
  importId: string;
  datasetVersion: string;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
  stagingPurgedAt: string | null;
  stagingRowCount: number | null;
  keepStaging: boolean;
}

export interface NutritionQueueImportResult {
  datasets: NutritionQueueDatasetResult[];
  skippedDirectories: Array<{ directory: string; reason: string }>;
}

export function parseNutritionQueueImportResult(
  value: unknown,
): NutritionQueueImportResult {
  const record = requireRecord(
    value,
    'Nutrition import job returned an unexpected result.',
  );
  if (
    !Array.isArray(record.datasets) ||
    !Array.isArray(record.skippedDirectories)
  ) {
    throw new Error('Nutrition import job returned an unexpected result.');
  }
  return {
    datasets: record.datasets.map(parseQueueDatasetResult),
    skippedDirectories: record.skippedDirectories.map(parseSkipped),
  };
}

function parseQueueDatasetResult(value: unknown): NutritionQueueDatasetResult {
  const record = requireRecord(
    value,
    'Nutrition import job returned an unexpected dataset result.',
  );
  return {
    directory: requireString(
      record,
      'directory',
      'Nutrition import dataset directory must be a string.',
    ),
    importId: requireString(
      record,
      'importId',
      'Nutrition import dataset importId must be a string.',
    ),
    datasetVersion: requireString(
      record,
      'datasetVersion',
      'Nutrition import dataset version must be a string.',
    ),
    foodCount: requireCount(record, 'foodCount'),
    nutrientCount: requireCount(record, 'nutrientCount'),
    portionCount: requireCount(record, 'portionCount'),
    stagingPurgedAt: requireNullableString(
      record,
      'stagingPurgedAt',
      'Nutrition import stagingPurgedAt must be a string or null.',
    ),
    stagingRowCount: requireNullableCount(record, 'stagingRowCount'),
    keepStaging: requireBoolean(
      record,
      'keepStaging',
      'Nutrition import keepStaging must be true or false.',
    ),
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
    report:
      record.report === null || record.report === undefined
        ? null
        : parseReferenceImportReport(record.report, 'usda-import-job', 200),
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
