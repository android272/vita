import {
  USDA_DATASET_IDS,
  USDA_UI_STATUSES,
  isNutritionImportSource,
  type NutritionImportSummary,
  type UsdaActiveBatchStatus,
  type UsdaBatchItemStatus,
  type UsdaCatalogStatus,
  type UsdaDatasetId,
  type UsdaNutritionOverview,
  type UsdaOfficialDatasetSummary,
  type UsdaPruneSummary,
  type UsdaQueuedBatch,
  type UsdaUiStatus,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

export function parseUsdaOverview(
  body: unknown,
  url: string,
  status: number,
): UsdaNutritionOverview {
  const record = requireRecord(body, 'USDA overview', url, status);
  return {
    catalog: parseCatalog(record.catalog, url, status),
    history: parseHistory(record.history, url, status),
    retainedStaging: parseHistory(record.retainedStaging, url, status),
    datasets: parseDatasets(record.datasets, url, status),
    batch: record.batch === null ? null : parseBatch(record.batch, url, status),
  };
}

export function parseUsdaQueuedBatch(
  body: unknown,
  url: string,
  status: number,
): UsdaQueuedBatch {
  const record = requireRecord(body, 'USDA queued batch', url, status);
  if (typeof record.batchId !== 'string' || record.state !== 'queued') {
    throw fail('USDA queued batch is missing batchId.', url, status);
  }
  if (!Array.isArray(record.jobs)) {
    throw fail('USDA queued batch jobs must be an array.', url, status);
  }
  return {
    batchId: record.batchId,
    state: 'queued',
    jobs: record.jobs.map((entry) => {
      const job = requireRecord(entry, 'USDA queued job', url, status);
      if (
        typeof job.datasetId !== 'string' ||
        typeof job.jobId !== 'string' ||
        job.state !== 'queued'
      ) {
        throw fail('USDA queued job is invalid.', url, status);
      }
      return {
        datasetId: job.datasetId,
        jobId: job.jobId,
        state: 'queued' as const,
      };
    }),
  };
}

export function parseUsdaPrune(
  body: unknown,
  url: string,
  status: number,
): UsdaPruneSummary {
  const record = requireRecord(body, 'USDA prune', url, status);
  if (
    typeof record.purgedImportCount !== 'number' ||
    typeof record.purgedRowCount !== 'number'
  ) {
    throw fail('USDA prune result is invalid.', url, status);
  }
  return {
    purgedImportCount: record.purgedImportCount,
    purgedRowCount: record.purgedRowCount,
  };
}

function parseCatalog(
  value: unknown,
  url: string,
  status: number,
): UsdaCatalogStatus {
  const record = requireRecord(value, 'USDA catalog', url, status);
  return {
    lastDatasetVersion: nullableString(record.lastDatasetVersion, url, status),
    lastImportedAt: nullableString(record.lastImportedAt, url, status),
    foodCount: requireCount(record.foodCount, 'foodCount', url, status),
    nutrientCount: requireCount(
      record.nutrientCount,
      'nutrientCount',
      url,
      status,
    ),
    portionCount: requireCount(
      record.portionCount,
      'portionCount',
      url,
      status,
    ),
  };
}

function parseHistory(
  value: unknown,
  url: string,
  status: number,
): NutritionImportSummary[] {
  if (!Array.isArray(value)) {
    throw fail('USDA import history must be an array.', url, status);
  }
  return value.map((entry) => parseImport(entry, url, status));
}

function parseImport(
  value: unknown,
  url: string,
  status: number,
): NutritionImportSummary {
  const record = requireRecord(value, 'USDA import', url, status);
  if (
    typeof record.id !== 'string' ||
    typeof record.source !== 'string' ||
    !isNutritionImportSource(record.source)
  ) {
    throw fail('USDA import row is invalid.', url, status);
  }
  if (typeof record.datasetVersion !== 'string') {
    throw fail('USDA import datasetVersion must be a string.', url, status);
  }
  const translationStatus = record.translationStatus;
  if (
    translationStatus !== 'LOADING' &&
    translationStatus !== 'LOADED' &&
    translationStatus !== 'SUCCEEDED' &&
    translationStatus !== 'FAILED'
  ) {
    throw fail('USDA import translationStatus is invalid.', url, status);
  }
  return {
    id: record.id,
    source: record.source,
    datasetVersion: record.datasetVersion,
    loadedAt: requireIso(record.loadedAt, 'loadedAt', url, status),
    translationStatus,
    translatedAt: nullableIso(record.translatedAt, url, status),
    errorMessage: nullableString(record.errorMessage, url, status),
    stagingPurgedAt: nullableIso(record.stagingPurgedAt, url, status),
    foodCount: nullableCount(record.foodCount, url, status),
    nutrientCount: nullableCount(record.nutrientCount, url, status),
    portionCount: nullableCount(record.portionCount, url, status),
    stagingRowCount: nullableCount(record.stagingRowCount, url, status),
  };
}

function parseDatasets(
  value: unknown,
  url: string,
  status: number,
): UsdaOfficialDatasetSummary[] {
  if (!Array.isArray(value)) {
    throw fail('USDA datasets must be an array.', url, status);
  }
  return value.map((entry) => {
    const record = requireRecord(entry, 'USDA dataset', url, status);
    if (
      typeof record.id !== 'string' ||
      !(USDA_DATASET_IDS as readonly string[]).includes(record.id) ||
      typeof record.label !== 'string' ||
      typeof record.datasetVersion !== 'string' ||
      typeof record.description !== 'string'
    ) {
      throw fail('USDA dataset is invalid.', url, status);
    }
    return {
      id: record.id as UsdaDatasetId,
      label: record.label,
      datasetVersion: record.datasetVersion,
      description: record.description,
    };
  });
}

function parseBatch(
  value: unknown,
  url: string,
  status: number,
): UsdaActiveBatchStatus {
  const record = requireRecord(value, 'USDA batch', url, status);
  if (typeof record.batchId !== 'string' || !Array.isArray(record.items)) {
    throw fail('USDA batch is invalid.', url, status);
  }
  return {
    batchId: record.batchId,
    active: record.active === true,
    canStartAnother: record.canStartAnother === true,
    currentDatasetId: nullableString(record.currentDatasetId, url, status),
    queuedDatasetIds: Array.isArray(record.queuedDatasetIds)
      ? record.queuedDatasetIds.filter(
          (entry): entry is string => typeof entry === 'string',
        )
      : [],
    items: record.items.map((entry) => parseBatchItem(entry, url, status)),
  };
}

function parseBatchItem(
  value: unknown,
  url: string,
  status: number,
): UsdaBatchItemStatus {
  const record = requireRecord(value, 'USDA batch item', url, status);
  if (
    typeof record.datasetId !== 'string' ||
    typeof record.label !== 'string' ||
    typeof record.jobId !== 'string' ||
    typeof record.status !== 'string' ||
    !(USDA_UI_STATUSES as readonly string[]).includes(record.status)
  ) {
    throw fail('USDA batch item is invalid.', url, status);
  }
  return {
    datasetId: record.datasetId,
    label: record.label,
    jobId: record.jobId,
    status: record.status as UsdaUiStatus,
    message: nullableString(record.message, url, status),
    error: nullableString(record.error, url, status),
    progressPercent: requireProgressPercent(
      record.progressPercent,
      url,
      status,
    ),
    stageLabel: requireStageLabel(record.stageLabel, url, status),
    foodCount: nullableCount(record.foodCount, url, status),
    nutrientCount: nullableCount(record.nutrientCount, url, status),
    portionCount: nullableCount(record.portionCount, url, status),
  };
}

function requireRecord(
  value: unknown,
  label: string,
  url: string,
  status: number,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw fail(`${label} must be an object.`, url, status);
  }
  return value as Record<string, unknown>;
}

function requireProgressPercent(
  value: unknown,
  url: string,
  status: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 100
  ) {
    throw fail(
      'USDA progressPercent must be an integer from 0 to 100.',
      url,
      status,
    );
  }
  return value;
}

function requireStageLabel(
  value: unknown,
  url: string,
  status: number,
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw fail('USDA stageLabel must be a string.', url, status);
  }
  return value;
}

function requireCount(
  value: unknown,
  key: string,
  url: string,
  status: number,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw fail(`USDA ${key} must be a non-negative integer.`, url, status);
  }
  return value;
}

function nullableCount(
  value: unknown,
  url: string,
  status: number,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return requireCount(value, 'count', url, status);
}

function nullableString(
  value: unknown,
  url: string,
  status: number,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    throw fail('USDA overview text must be a string or null.', url, status);
  }
  return value;
}

function requireIso(
  value: unknown,
  key: string,
  url: string,
  status: number,
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw fail(`USDA ${key} must be a timestamp.`, url, status);
  }
  return value;
}

function nullableIso(
  value: unknown,
  url: string,
  status: number,
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return requireIso(value, 'timestamp', url, status);
}

function fail(message: string, url: string, status: number): ApiClientError {
  return new ApiClientError(message, { status, url });
}
