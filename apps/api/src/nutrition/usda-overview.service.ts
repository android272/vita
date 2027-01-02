import { Injectable } from '@nestjs/common';
import {
  USDA_ACQUIRE_JOB_NAME,
  type UsdaAcquireJobData,
  type UsdaAcquireProgress,
} from '../jobs/reference-import-job.js';
import type { UsdaListedJob } from '../jobs/reference-import-queue.service.js';
import { ReferenceImportQueueService } from '../jobs/reference-import-queue.service.js';
import type { ReferenceImportRecord } from './nutrition-ingestion.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';
import { ReferenceImportCoreService } from '../reference-data/pipeline/reference-import-core.service.js';
import {
  USDA_OFFICIAL_DATASETS,
  officialUsdaDataset,
  type UsdaDatasetId,
} from './usda-datasets.js';
import {
  clampProgressPercent,
  progressForUiStatus,
  userFacingUsdaError,
} from './usda-progress.js';

export type UsdaUiStatus =
  | 'Queued'
  | 'Downloading'
  | 'Extracting'
  | 'Importing'
  | 'Completed'
  | 'Failed';

export interface UsdaOverviewDataset {
  id: UsdaDatasetId;
  label: string;
  datasetVersion: string;
  description: string;
}

export interface UsdaBatchItem {
  datasetId: string;
  label: string;
  jobId: string;
  status: UsdaUiStatus;
  message: string | null;
  error: string | null;
  progressPercent: number;
  stageLabel: string;
  foodCount: number | null;
  nutrientCount: number | null;
  portionCount: number | null;
  processedRows?: number | null;
  processedBytes?: number | null;
  totalBytes?: number | null;
}

export interface UsdaActiveBatch {
  batchId: string;
  active: boolean;
  canStartAnother: boolean;
  currentDatasetId: string | null;
  queuedDatasetIds: string[];
  items: UsdaBatchItem[];
}

export interface UsdaNutritionOverview {
  catalog: {
    lastDatasetVersion: string | null;
    lastImportedAt: string | null;
    foodCount: number;
    nutrientCount: number;
    portionCount: number;
  };
  history: ReferenceImportRecord[];
  retainedStaging: ReferenceImportRecord[];
  datasets: UsdaOverviewDataset[];
  batch: UsdaActiveBatch | null;
}

@Injectable()
export class UsdaOverviewService {
  constructor(
    private readonly imports: UsdaBulkImportService,
    private readonly queue: ReferenceImportQueueService,
    private readonly core: ReferenceImportCoreService,
  ) {}

  async overview(): Promise<UsdaNutritionOverview> {
    await this.core.recoverInterruptedImports();
    const [catalog, history, retainedStaging, jobs] = await Promise.all([
      this.imports.catalogStatus(),
      this.imports.listImports(10),
      this.imports.retainedStaging(),
      this.queue.listJobs(),
    ]);
    return {
      catalog,
      history,
      retainedStaging,
      datasets: USDA_OFFICIAL_DATASETS.map((dataset) => ({
        id: dataset.id,
        label: dataset.label,
        datasetVersion: dataset.datasetVersion,
        description: dataset.description,
      })),
      batch: batchFromJobs(jobs),
    };
  }
}

export function batchFromJobs(jobs: UsdaListedJob[]): UsdaActiveBatch | null {
  const acquire = jobs.filter(
    (job): job is UsdaListedJob & { data: UsdaAcquireJobData } =>
      job.name === USDA_ACQUIRE_JOB_NAME && isAcquireData(job.data),
  );
  const activeJobs = acquire.filter((job) => isActiveState(job.state));
  const batchId = latestBatchId(activeJobs.length > 0 ? activeJobs : acquire);
  if (batchId === null) {
    return null;
  }
  const items = acquire
    .filter((job) => job.data.batchId === batchId)
    .sort((left, right) => left.data.datasetIndex - right.data.datasetIndex)
    .map(toBatchItem);
  const current = items.find(
    (item) =>
      item.status === 'Downloading' ||
      item.status === 'Extracting' ||
      item.status === 'Importing',
  );
  const queued = items
    .filter((item) => item.status === 'Queued')
    .map((item) => item.datasetId);
  const active = activeJobs.some((job) => job.data.batchId === batchId);
  return {
    batchId,
    active,
    canStartAnother: !active,
    currentDatasetId: current?.datasetId ?? queued[0] ?? null,
    queuedDatasetIds: queued,
    items,
  };
}

function latestBatchId(
  jobs: Array<UsdaListedJob & { data: UsdaAcquireJobData }>,
): string | null {
  if (jobs.length === 0) {
    return null;
  }
  const ranked = [...jobs].sort((left, right) =>
    right.jobId.localeCompare(left.jobId, undefined, { numeric: true }),
  );
  return ranked[0]?.data.batchId ?? null;
}

function toBatchItem(
  job: UsdaListedJob & { data: UsdaAcquireJobData },
): UsdaBatchItem {
  const dataset = safeDataset(job.data.datasetId);
  const progress = isAcquireProgress(job.progress) ? job.progress : null;
  const status = uiStatus(job.state, progress);
  const fallback = progressForUiStatus(status);
  const counts = job.result?.datasets[0];
  const progressPercent =
    status === 'Completed'
      ? 100
      : clampProgressPercent(
          progress?.progressPercent ?? fallback.progressPercent,
        );
  const stageLabel =
    status === 'Failed'
      ? 'Failed'
      : status === 'Completed'
        ? 'Completed'
        : (progress?.stageLabel ?? fallback.stageLabel);
  return {
    datasetId: job.data.datasetId,
    label: dataset,
    jobId: job.jobId,
    status,
    message: stageLabel,
    error: userFacingUsdaError(
      job.error ?? (status === 'Failed' ? (progress?.message ?? null) : null),
    ),
    progressPercent,
    stageLabel,
    foodCount: counts?.foodCount ?? null,
    nutrientCount: counts?.nutrientCount ?? null,
    portionCount: counts?.portionCount ?? null,
    processedRows: progress?.processedRows ?? null,
    processedBytes: progress?.processedBytes ?? null,
    totalBytes: progress?.totalBytes ?? null,
  };
}

function uiStatus(
  state: string,
  progress: UsdaAcquireProgress | null,
): UsdaUiStatus {
  if (state === 'failed') {
    return 'Failed';
  }
  if (state === 'completed') {
    return 'Completed';
  }
  if (state === 'waiting' || state === 'delayed') {
    return 'Queued';
  }
  if (progress?.phase === 'downloading') {
    return 'Downloading';
  }
  if (progress?.phase === 'extracting') {
    return 'Extracting';
  }
  if (progress?.phase === 'failed') {
    return 'Failed';
  }
  if (progress?.phase === 'completed') {
    return 'Completed';
  }
  return 'Importing';
}

function isActiveState(state: string): boolean {
  return (
    state === 'waiting' ||
    state === 'active' ||
    state === 'delayed' ||
    state === 'waiting-children'
  );
}

function isAcquireData(value: unknown): value is UsdaAcquireJobData {
  return (
    typeof value === 'object' &&
    value !== null &&
    'batchId' in value &&
    'datasetId' in value
  );
}

function isAcquireProgress(value: unknown): value is UsdaAcquireProgress {
  return (
    typeof value === 'object' &&
    value !== null &&
    'datasetId' in value &&
    'phase' in value
  );
}

function safeDataset(id: string): string {
  if (id === 'foundation' || id === 'sr_legacy') {
    return officialUsdaDataset(id).label;
  }
  if (id === 'upload') {
    return 'Uploaded zip';
  }
  return id;
}
