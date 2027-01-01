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

export interface NutritionProgressCounters {
  processedRows?: number;
  processedBytes?: number;
  totalBytes?: number | null;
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

const PHASE_RANGE: Record<
  NutritionImportProgressPhase,
  { start: number; end: number }
> = {
  discover: { start: 35, end: 40 },
  read: { start: 40, end: 54 },
  stage: { start: 55, end: 74 },
  translate: { start: 75, end: 89 },
  purge: { start: 90, end: 99 },
  complete: { start: 100, end: 100 },
};

/**
 * Interpolate progress inside a phase from rows or bytes.
 * The caller keeps the previous percent so a run never moves backward.
 */
export function importPhaseProgressWithCounters(
  phase: NutritionImportProgressPhase,
  counters: NutritionProgressCounters,
  previousPercent: number,
): NutritionStageProgress {
  const stage = importPhaseProgress(phase);
  const range = PHASE_RANGE[phase];
  const ratio = progressRatio(counters);
  const interpolated =
    ratio === null
      ? stage.progressPercent
      : clampProgressPercent(range.start + ratio * (range.end - range.start));
  return {
    progressPercent: Math.max(
      previousPercent,
      interpolated,
      stage.progressPercent,
    ),
    stageLabel: stage.stageLabel,
  };
}

export function formatNutritionProgressCounters(
  counters: NutritionProgressCounters,
): string | null {
  const parts: string[] = [];
  if (
    typeof counters.processedRows === 'number' &&
    Number.isFinite(counters.processedRows)
  ) {
    parts.push(`${Math.max(0, Math.round(counters.processedRows))} rows`);
  }
  if (
    typeof counters.processedBytes === 'number' &&
    Number.isFinite(counters.processedBytes)
  ) {
    const processed = Math.max(0, Math.round(counters.processedBytes));
    if (
      typeof counters.totalBytes === 'number' &&
      Number.isFinite(counters.totalBytes) &&
      counters.totalBytes > 0
    ) {
      parts.push(`${processed} of ${Math.round(counters.totalBytes)} bytes`);
    } else {
      parts.push(`${processed} bytes`);
    }
  }
  return parts.length === 0 ? null : parts.join(', ');
}

function progressRatio(counters: NutritionProgressCounters): number | null {
  if (
    typeof counters.totalBytes === 'number' &&
    counters.totalBytes > 0 &&
    typeof counters.processedBytes === 'number'
  ) {
    return Math.min(
      1,
      Math.max(0, counters.processedBytes / counters.totalBytes),
    );
  }
  return null;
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
