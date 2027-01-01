export type NutritionImportProgressPhase =
  'discover' | 'read' | 'stage' | 'translate' | 'purge' | 'complete';

export const NUTRITION_STAGE_LABELS = {
  queued: 'Queued',
  downloading: 'Downloading archive',
  extracting: 'Extracting files',
  reading: 'Reading source files',
  staging: 'Staging dataset',
  importing: 'Importing foods and nutrients',
  cleaning: 'Cleaning up staging',
  completed: 'Completed',
  failed: 'Failed',
} as const;

export interface NutritionStageProgress {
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
  phase: NutritionImportProgressPhase,
): NutritionStageProgress {
  if (phase === 'discover' || phase === 'read') {
    return { progressPercent: 40, stageLabel: NUTRITION_STAGE_LABELS.reading };
  }
  if (phase === 'stage') {
    return { progressPercent: 55, stageLabel: NUTRITION_STAGE_LABELS.staging };
  }
  if (phase === 'translate') {
    return {
      progressPercent: 75,
      stageLabel: NUTRITION_STAGE_LABELS.importing,
    };
  }
  if (phase === 'purge') {
    return { progressPercent: 90, stageLabel: NUTRITION_STAGE_LABELS.cleaning };
  }
  return { progressPercent: 100, stageLabel: NUTRITION_STAGE_LABELS.completed };
}

export function containsInternalNutritionDetail(value: string): boolean {
  return INTERNAL_PATH.test(value) || BYTE_COUNT.test(value);
}

export function userFacingNutritionImportError(
  displayName: string,
  value: string | null,
): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.replace(/\s+/g, ' ').trim();
  const failed = `${displayName} import failed.`;
  if (trimmed === '') {
    return failed;
  }
  if (/expired transaction|transaction was \d+ ms/i.test(trimmed)) {
    return `${displayName} import timed out while writing the dataset.`;
  }
  if (
    !containsInternalNutritionDetail(trimmed) &&
    !/prisma\./i.test(trimmed) &&
    !/Invalid `/.test(trimmed)
  ) {
    return trimmed;
  }
  const afterFailed = trimmed.match(/failed:\s*(.+)$/i);
  if (
    afterFailed?.[1] !== undefined &&
    !containsInternalNutritionDetail(afterFailed[1]) &&
    !/prisma\./i.test(afterFailed[1]) &&
    !/Invalid `/.test(afterFailed[1])
  ) {
    return afterFailed[1].trim();
  }
  if (/not found/i.test(trimmed)) {
    return `${displayName} import path was not found.`;
  }
  return failed;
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
  if (trimmed === '' || containsInternalNutritionDetail(trimmed)) {
    return null;
  }
  return trimmed;
}
