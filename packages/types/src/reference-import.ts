export const NUTRITION_IMPORT_SOURCES = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
] as const;

export type NutritionImportSource = (typeof NUTRITION_IMPORT_SOURCES)[number];

export function isNutritionImportSource(
  value: string,
): value is NutritionImportSource {
  return (NUTRITION_IMPORT_SOURCES as readonly string[]).includes(value);
}

export const USDA_DATASET_IDS = ['foundation', 'sr_legacy'] as const;

export type UsdaDatasetId = (typeof USDA_DATASET_IDS)[number];

export const USDA_UI_STATUSES = [
  'Queued',
  'Downloading',
  'Extracting',
  'Importing',
  'Completed',
  'Failed',
] as const;

export type UsdaUiStatus = (typeof USDA_UI_STATUSES)[number];

export interface UsdaOfficialDatasetSummary {
  id: UsdaDatasetId;
  label: string;
  datasetVersion: string;
  description: string;
}

export const REFERENCE_IMPORT_REPORT_VERSION = 1;

export const NUTRITION_IMPORT_ENTITY_TYPES = [
  'foods',
  'nutrientDefinitions',
  'foodNutrients',
  'portions',
  'referenceData',
] as const;

export type NutritionImportEntityType =
  (typeof NUTRITION_IMPORT_ENTITY_TYPES)[number];

/** Domain-defined entity type key stored on a reference import report. */
export type ReferenceImportEntityType = string;

export const REFERENCE_IMPORT_REPORT_PHASES = [
  'reading',
  'staging',
  'validating',
  'writing',
  'purging',
  'downloading',
  'extracting',
] as const;

export type ReferenceImportReportPhase =
  (typeof REFERENCE_IMPORT_REPORT_PHASES)[number];

export const REFERENCE_IMPORT_REPORT_REASON_LIMIT = 50;
export const REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT = 100;
export const REFERENCE_IMPORT_REPORT_SAMPLE_LIMIT = 5;

export const REFERENCE_IMPORT_STATUSES = [
  'LOADING',
  'LOADED',
  'SUCCEEDED',
  'FAILED',
] as const;

export type ReferenceImportStatus = (typeof REFERENCE_IMPORT_STATUSES)[number];

export interface ReferenceImportEntityCounts {
  read: number;
  staged: number;
  imported: number;
  updated: number;
  skipped: number;
  rejected: number;
}

export interface ReferenceImportReasonSample {
  sourceId: string | null;
  fileName: string | null;
  rowNumber: number | null;
}

export interface ReferenceImportReasonGroup {
  entityType: ReferenceImportEntityType;
  reason: string;
  count: number;
  samples: ReferenceImportReasonSample[];
}

export interface ReferenceImportUnmappedCode {
  sourceCode: string;
  count: number;
}

export interface ReferenceImportPhaseDurations {
  readingMs: number | null;
  stagingMs: number | null;
  validatingMs: number | null;
  writingMs: number | null;
  purgingMs: number | null;
  downloadingMs: number | null;
  extractingMs: number | null;
  totalMs: number | null;
}

/**
 * Small summary of one reference-data import. It survives staging purge.
 * It is not a copy of staging rows.
 */
export interface ReferenceImportReport {
  version: typeof REFERENCE_IMPORT_REPORT_VERSION;
  complete: boolean;
  failedPhase: ReferenceImportReportPhase | null;
  entities: Record<string, ReferenceImportEntityCounts>;
  skipped: ReferenceImportReasonGroup[];
  skippedOtherCount: number;
  rejected: ReferenceImportReasonGroup[];
  rejectedOtherCount: number;
  unmappedCodes: ReferenceImportUnmappedCode[];
  unmappedCodesOtherCount: number;
  durations: ReferenceImportPhaseDurations;
}

export interface ReferenceImportSummary {
  id: string;
  sourceCode: string;
  domain: string;
  datasetVersion: string;
  loadedAt: string;
  translationStatus: ReferenceImportStatus;
  translatedAt: string | null;
  errorMessage: string | null;
  stagingPurgedAt: string | null;
  entityCounts: Record<string, number> | null;
  totalImportedCount: number | null;
  stagingRowCount: number | null;
  report: ReferenceImportReport | null;
  resumable: boolean;
  checkpointPhase: string | null;
  checkpointOrdinal: number | null;
  resumeExpiresAt: string | null;
}

export interface UsdaCatalogStatus {
  lastDatasetVersion: string | null;
  lastImportedAt: string | null;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
}

export interface UsdaBatchItemStatus {
  datasetId: string;
  label: string;
  jobId: string;
  status: UsdaUiStatus;
  /** Clean user-facing stage label. Never a server path or byte count. */
  message: string | null;
  error: string | null;
  /** Integer from 0 to 100. */
  progressPercent: number;
  /** Short stage label shown next to the progress bar. */
  stageLabel: string;
  foodCount: number | null;
  nutrientCount: number | null;
  portionCount: number | null;
  processedRows?: number | null;
  processedBytes?: number | null;
  totalBytes?: number | null;
}

export interface UsdaActiveBatchStatus {
  batchId: string;
  active: boolean;
  canStartAnother: boolean;
  currentDatasetId: string | null;
  queuedDatasetIds: string[];
  items: UsdaBatchItemStatus[];
}

export interface UsdaNutritionOverview {
  catalog: UsdaCatalogStatus;
  history: ReferenceImportSummary[];
  retainedStaging: ReferenceImportSummary[];
  datasets: UsdaOfficialDatasetSummary[];
  batch: UsdaActiveBatchStatus | null;
}

export interface UsdaQueuedBatch {
  batchId: string;
  state: 'queued';
  jobs: Array<{ datasetId: string; jobId: string; state: 'queued' }>;
}

export interface UsdaPruneSummary {
  purgedImportCount: number;
  purgedRowCount: number;
}

export const CNF_DATASET_IDS = ['cnf_2026'] as const;

export type CnfDatasetId = (typeof CNF_DATASET_IDS)[number];

export interface CnfOfficialDatasetSummary {
  id: CnfDatasetId;
  label: string;
  datasetVersion: string;
  description: string;
}

export interface CnfNutritionOverview {
  catalog: UsdaCatalogStatus;
  history: ReferenceImportSummary[];
  retainedStaging: ReferenceImportSummary[];
  datasets: CnfOfficialDatasetSummary[];
  batch: UsdaActiveBatchStatus | null;
  queueBusy: boolean;
}
