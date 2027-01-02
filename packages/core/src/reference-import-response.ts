import {
  REFERENCE_IMPORT_REPORT_PHASES,
  REFERENCE_IMPORT_REPORT_REASON_LIMIT,
  REFERENCE_IMPORT_REPORT_SAMPLE_LIMIT,
  REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT,
  REFERENCE_IMPORT_REPORT_VERSION,
  CNF_DATASET_IDS,
  USDA_DATASET_IDS,
  USDA_UI_STATUSES,
  type ReferenceImportEntityCounts,
  type ReferenceImportEntityType,
  type ReferenceImportPhaseDurations,
  type ReferenceImportReasonGroup,
  type ReferenceImportReasonSample,
  type ReferenceImportReport,
  type ReferenceImportReportPhase,
  type ReferenceImportSummary,
  type ReferenceImportUnmappedCode,
  type CnfNutritionOverview,
  type CnfOfficialDatasetSummary,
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

export function parseCnfOverview(
  body: unknown,
  url: string,
  status: number,
): CnfNutritionOverview {
  const record = requireRecord(body, 'CNF overview', url, status);
  if (typeof record.queueBusy !== 'boolean') {
    throw fail('CNF overview queueBusy must be a boolean.', url, status);
  }
  return {
    catalog: parseCatalog(record.catalog, url, status),
    history: parseHistory(record.history, url, status),
    retainedStaging: parseHistory(record.retainedStaging, url, status),
    datasets: parseCnfDatasets(record.datasets, url, status),
    batch: record.batch === null ? null : parseBatch(record.batch, url, status),
    queueBusy: record.queueBusy,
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
): ReferenceImportSummary[] {
  if (!Array.isArray(value)) {
    throw fail('USDA import history must be an array.', url, status);
  }
  return value.map((entry) => parseImport(entry, url, status));
}

function parseImport(
  value: unknown,
  url: string,
  status: number,
): ReferenceImportSummary {
  const record = requireRecord(value, 'USDA import', url, status);
  const sourceCode =
    typeof record.sourceCode === 'string'
      ? record.sourceCode
      : typeof record.source === 'string'
        ? record.source
        : null;
  if (typeof record.id !== 'string' || sourceCode === null) {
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
    sourceCode,
    domain: typeof record.domain === 'string' ? record.domain : 'nutrition',
    datasetVersion: record.datasetVersion,
    loadedAt: requireIso(record.loadedAt, 'loadedAt', url, status),
    translationStatus,
    translatedAt: nullableIso(record.translatedAt, url, status),
    errorMessage: nullableString(record.errorMessage, url, status),
    stagingPurgedAt: nullableIso(record.stagingPurgedAt, url, status),
    entityCounts: parseEntityCountRecord(record.entityCounts),
    totalImportedCount: nullableCount(record.totalImportedCount, url, status),
    stagingRowCount: nullableCount(record.stagingRowCount, url, status),
    report:
      record.report === null || record.report === undefined
        ? null
        : parseReferenceImportReport(record.report, url, status),
    resumable: record.resumable === true,
    checkpointPhase:
      record.checkpointPhase === undefined || record.checkpointPhase === null
        ? null
        : typeof record.checkpointPhase === 'string'
          ? record.checkpointPhase
          : null,
    checkpointOrdinal: nullableCount(record.checkpointOrdinal, url, status),
    resumeExpiresAt:
      record.resumeExpiresAt === undefined || record.resumeExpiresAt === null
        ? null
        : requireIso(record.resumeExpiresAt, 'resumeExpiresAt', url, status),
  };
}

export function parseReferenceImportReport(
  value: unknown,
  url: string,
  status: number,
): ReferenceImportReport {
  const record = requireRecord(value, 'Nutrition import report', url, status);
  if (record.version !== REFERENCE_IMPORT_REPORT_VERSION) {
    throw fail('Nutrition import report version is invalid.', url, status);
  }
  if (typeof record.complete !== 'boolean') {
    throw fail(
      'Nutrition import report complete must be a boolean.',
      url,
      status,
    );
  }
  const failedPhase = parseFailedPhase(record.failedPhase, url, status);
  return {
    version: REFERENCE_IMPORT_REPORT_VERSION,
    complete: record.complete,
    failedPhase,
    entities: parseEntities(record.entities, url, status),
    skipped: parseReasonGroups(record.skipped, 'skipped', url, status),
    skippedOtherCount: requireCount(
      record.skippedOtherCount,
      'skippedOtherCount',
      url,
      status,
    ),
    rejected: parseReasonGroups(record.rejected, 'rejected', url, status),
    rejectedOtherCount: requireCount(
      record.rejectedOtherCount,
      'rejectedOtherCount',
      url,
      status,
    ),
    unmappedCodes: parseUnmapped(record.unmappedCodes, url, status),
    unmappedCodesOtherCount: requireCount(
      record.unmappedCodesOtherCount,
      'unmappedCodesOtherCount',
      url,
      status,
    ),
    durations: parseDurations(record.durations, url, status),
  };
}

function parseFailedPhase(
  value: unknown,
  url: string,
  status: number,
): ReferenceImportReportPhase | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (
    typeof value !== 'string' ||
    !(REFERENCE_IMPORT_REPORT_PHASES as readonly string[]).includes(value)
  ) {
    throw fail('Nutrition import report failedPhase is invalid.', url, status);
  }
  return value as ReferenceImportReportPhase;
}

function parseEntities(
  value: unknown,
  url: string,
  status: number,
): Record<ReferenceImportEntityType, ReferenceImportEntityCounts> {
  const record = requireRecord(
    value,
    'Nutrition import report entities',
    url,
    status,
  );
  const entities: Record<string, ReferenceImportEntityCounts> = {};
  for (const entityType of Object.keys(record)) {
    entities[entityType] = parseEntityCounts(
      record[entityType],
      entityType,
      url,
      status,
    );
  }
  return entities;
}

function parseEntityCountRecord(value: unknown): Record<string, number> | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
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

function parseEntityCounts(
  value: unknown,
  entityType: string,
  url: string,
  status: number,
): ReferenceImportEntityCounts {
  const record = requireRecord(
    value,
    `Nutrition import report ${entityType}`,
    url,
    status,
  );
  return {
    read: requireCount(record.read, `${entityType}.read`, url, status),
    staged: requireCount(record.staged, `${entityType}.staged`, url, status),
    imported: requireCount(
      record.imported,
      `${entityType}.imported`,
      url,
      status,
    ),
    updated: requireCount(record.updated, `${entityType}.updated`, url, status),
    skipped: requireCount(record.skipped, `${entityType}.skipped`, url, status),
    rejected: requireCount(
      record.rejected,
      `${entityType}.rejected`,
      url,
      status,
    ),
  };
}

function parseReasonGroups(
  value: unknown,
  label: string,
  url: string,
  status: number,
): ReferenceImportReasonGroup[] {
  if (!Array.isArray(value)) {
    throw fail(
      `Nutrition import report ${label} must be an array.`,
      url,
      status,
    );
  }
  if (value.length > REFERENCE_IMPORT_REPORT_REASON_LIMIT) {
    throw fail(
      `Nutrition import report ${label} exceeds ${REFERENCE_IMPORT_REPORT_REASON_LIMIT} groups.`,
      url,
      status,
    );
  }
  return value.map((entry) => parseReasonGroup(entry, url, status));
}

function parseReasonGroup(
  value: unknown,
  url: string,
  status: number,
): ReferenceImportReasonGroup {
  const record = requireRecord(value, 'Nutrition import reason', url, status);
  if (
    typeof record.entityType !== 'string' ||
    record.entityType.trim() === ''
  ) {
    throw fail('Nutrition import reason entityType is invalid.', url, status);
  }
  if (typeof record.reason !== 'string' || record.reason.trim() === '') {
    throw fail('Nutrition import reason code is invalid.', url, status);
  }
  if (!Array.isArray(record.samples)) {
    throw fail(
      'Nutrition import reason samples must be an array.',
      url,
      status,
    );
  }
  if (record.samples.length > REFERENCE_IMPORT_REPORT_SAMPLE_LIMIT) {
    throw fail(
      `Nutrition import reason samples exceed ${REFERENCE_IMPORT_REPORT_SAMPLE_LIMIT}.`,
      url,
      status,
    );
  }
  return {
    entityType: record.entityType as ReferenceImportEntityType,
    reason: record.reason,
    count: requireCount(record.count, 'reason.count', url, status),
    samples: record.samples.map((sample) => parseSample(sample, url, status)),
  };
}

function parseSample(
  value: unknown,
  url: string,
  status: number,
): ReferenceImportReasonSample {
  const record = requireRecord(value, 'Nutrition import sample', url, status);
  const sourceId = nullableString(record.sourceId, url, status);
  const fileName = nullableString(record.fileName, url, status);
  const rowNumber =
    record.rowNumber === null || record.rowNumber === undefined
      ? null
      : requireCount(record.rowNumber, 'sample.rowNumber', url, status);
  if (sourceId === null && (fileName === null || rowNumber === null)) {
    throw fail(
      'Nutrition import sample needs a source id or a file name and row number.',
      url,
      status,
    );
  }
  return { sourceId, fileName, rowNumber };
}

function parseUnmapped(
  value: unknown,
  url: string,
  status: number,
): ReferenceImportUnmappedCode[] {
  if (!Array.isArray(value)) {
    throw fail(
      'Nutrition import report unmappedCodes must be an array.',
      url,
      status,
    );
  }
  if (value.length > REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT) {
    throw fail(
      `Nutrition import report unmappedCodes exceeds ${REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT} groups.`,
      url,
      status,
    );
  }
  return value.map((entry) => {
    const record = requireRecord(
      entry,
      'Nutrition import unmapped nutrient',
      url,
      status,
    );
    if (
      typeof record.sourceCode !== 'string' ||
      record.sourceCode.trim() === ''
    ) {
      throw fail(
        'Nutrition import unmapped nutrient sourceCode is invalid.',
        url,
        status,
      );
    }
    return {
      sourceCode: record.sourceCode,
      count: requireCount(record.count, 'unmapped.count', url, status),
    };
  });
}

function parseDurations(
  value: unknown,
  url: string,
  status: number,
): ReferenceImportPhaseDurations {
  const record = requireRecord(
    value,
    'Nutrition import report durations',
    url,
    status,
  );
  return {
    readingMs: nullableCount(record.readingMs, url, status),
    stagingMs: nullableCount(record.stagingMs, url, status),
    validatingMs: nullableCount(record.validatingMs, url, status),
    writingMs: nullableCount(record.writingMs, url, status),
    purgingMs: nullableCount(record.purgingMs, url, status),
    downloadingMs: nullableCount(record.downloadingMs, url, status),
    extractingMs: nullableCount(record.extractingMs, url, status),
    totalMs: nullableCount(record.totalMs, url, status),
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

function parseCnfDatasets(
  value: unknown,
  url: string,
  status: number,
): CnfOfficialDatasetSummary[] {
  if (!Array.isArray(value)) {
    throw fail('CNF datasets must be an array.', url, status);
  }
  return value.map((entry) => {
    const record = requireRecord(entry, 'CNF dataset', url, status);
    if (
      typeof record.id !== 'string' ||
      !(CNF_DATASET_IDS as readonly string[]).includes(record.id) ||
      typeof record.label !== 'string' ||
      typeof record.datasetVersion !== 'string' ||
      typeof record.description !== 'string'
    ) {
      throw fail('CNF dataset is invalid.', url, status);
    }
    return {
      id: record.id as CnfOfficialDatasetSummary['id'],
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
    processedRows: optionalCount(record.processedRows),
    processedBytes: optionalCount(record.processedBytes),
    totalBytes: optionalCount(record.totalBytes),
  };
}

function optionalCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    return null;
  }
  return value;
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
