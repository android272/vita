export type UsdaAcquireProgressPhase =
  | 'queued'
  | 'downloading'
  | 'extracting'
  | 'importing'
  | 'completed'
  | 'failed';

export type UsdaImportProgressPhase =
  'discover' | 'read' | 'stage' | 'translate' | 'purge' | 'complete';

export const USDA_STAGE_LABELS = {
  queued: 'Queued',
  downloading: 'Downloading archive',
  extracting: 'Extracting files',
  reading: 'Reading CSV files',
  staging: 'Staging dataset',
  importing: 'Importing foods and nutrients',
  cleaning: 'Cleaning up staging',
  completed: 'Completed',
  failed: 'Failed',
} as const;

export interface UsdaStageProgress {
  progressPercent: number;
  stageLabel: string;
}

const INTERNAL_PATH =
  /(?:\/tmp\/|\/var\/|\/home\/|\/opt\/|\/usr\/|\/app\/|[A-Za-z]:\\)[^\s,)]+/;
const BYTE_COUNT = /\b\d[\d,]*\s*bytes\b/i;

export function clampProgressPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function downloadProgressPercent(
  receivedBytes: number,
  totalBytes: number | null,
): number {
  if (totalBytes === null || totalBytes <= 0) {
    return receivedBytes > 0 ? 15 : 5;
  }
  const ratio = Math.min(1, Math.max(0, receivedBytes / totalBytes));
  return clampProgressPercent(5 + ratio * 20);
}

export function importPhaseProgress(
  phase: UsdaImportProgressPhase,
): UsdaStageProgress {
  if (phase === 'discover' || phase === 'read') {
    return { progressPercent: 40, stageLabel: USDA_STAGE_LABELS.reading };
  }
  if (phase === 'stage') {
    return { progressPercent: 55, stageLabel: USDA_STAGE_LABELS.staging };
  }
  if (phase === 'translate') {
    return { progressPercent: 75, stageLabel: USDA_STAGE_LABELS.importing };
  }
  if (phase === 'purge') {
    return { progressPercent: 90, stageLabel: USDA_STAGE_LABELS.cleaning };
  }
  return { progressPercent: 100, stageLabel: USDA_STAGE_LABELS.completed };
}

export function acquirePhaseProgress(
  phase: UsdaAcquireProgressPhase,
  downloadPercent = 5,
): UsdaStageProgress {
  if (phase === 'queued') {
    return { progressPercent: 0, stageLabel: USDA_STAGE_LABELS.queued };
  }
  if (phase === 'downloading') {
    return {
      progressPercent: clampProgressPercent(
        Math.min(25, Math.max(5, downloadPercent)),
      ),
      stageLabel: USDA_STAGE_LABELS.downloading,
    };
  }
  if (phase === 'extracting') {
    return { progressPercent: 30, stageLabel: USDA_STAGE_LABELS.extracting };
  }
  if (phase === 'importing') {
    return { progressPercent: 40, stageLabel: USDA_STAGE_LABELS.reading };
  }
  if (phase === 'completed') {
    return { progressPercent: 100, stageLabel: USDA_STAGE_LABELS.completed };
  }
  return { progressPercent: 0, stageLabel: USDA_STAGE_LABELS.failed };
}

export function progressForUiStatus(
  status:
    | 'Queued'
    | 'Downloading'
    | 'Extracting'
    | 'Importing'
    | 'Completed'
    | 'Failed',
): UsdaStageProgress {
  if (status === 'Queued') {
    return acquirePhaseProgress('queued');
  }
  if (status === 'Downloading') {
    return acquirePhaseProgress('downloading');
  }
  if (status === 'Extracting') {
    return acquirePhaseProgress('extracting');
  }
  if (status === 'Completed') {
    return acquirePhaseProgress('completed');
  }
  if (status === 'Failed') {
    return acquirePhaseProgress('failed');
  }
  return acquirePhaseProgress('importing');
}

export function containsInternalUsdaDetail(value: string): boolean {
  return INTERNAL_PATH.test(value) || BYTE_COUNT.test(value);
}

export function userFacingUsdaError(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (trimmed === '') {
    return 'USDA import failed.';
  }
  if (/expired transaction|transaction was \d+ ms/i.test(trimmed)) {
    return 'USDA import timed out while writing the dataset.';
  }
  if (/food\.csv was found/i.test(trimmed)) {
    return 'The zip does not contain a USDA FoodData Central CSV dataset.';
  }
  if (
    !containsInternalUsdaDetail(trimmed) &&
    !/prisma\./i.test(trimmed) &&
    !/Invalid `/.test(trimmed)
  ) {
    return trimmed;
  }
  const afterFailed = trimmed.match(/failed:\s*(.+)$/i);
  if (
    afterFailed?.[1] !== undefined &&
    !containsInternalUsdaDetail(afterFailed[1]) &&
    !/prisma\./i.test(afterFailed[1]) &&
    !/Invalid `/.test(afterFailed[1])
  ) {
    return afterFailed[1].trim();
  }
  if (/not found/i.test(trimmed)) {
    return 'USDA import path was not found.';
  }
  if (/incomplete archive/i.test(trimmed)) {
    return 'USDA served an incomplete archive. Retry the download, or upload the official USDA zip instead.';
  }
  return 'USDA import failed.';
}

export function readProgressPercent(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return null;
  }
  if (value < 0 || value > 100) {
    return null;
  }
  return value;
}

export function readStageLabel(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === '' || containsInternalUsdaDetail(trimmed)) {
    return null;
  }
  return trimmed;
}
