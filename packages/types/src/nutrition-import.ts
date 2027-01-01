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

export interface NutritionImportSummary {
  id: string;
  source: NutritionImportSource;
  datasetVersion: string;
  loadedAt: string;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  translatedAt: string | null;
  errorMessage: string | null;
  stagingPurgedAt: string | null;
  foodCount: number | null;
  nutrientCount: number | null;
  portionCount: number | null;
  stagingRowCount: number | null;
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
  history: NutritionImportSummary[];
  retainedStaging: NutritionImportSummary[];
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
