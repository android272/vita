import {
  clampProgressPercent,
  containsInternalImportDetail,
  downloadProgressPercent,
  importPhaseProgress as coreImportPhaseProgress,
  readProgressPercent,
  readStageLabel,
  userFacingReferenceImportError,
  type ReferenceImportProgressPhase,
  type ReferenceStageProgress,
} from '../reference-data/pipeline/reference-import-progress.js';

export type UsdaAcquireProgressPhase =
  | 'queued'
  | 'downloading'
  | 'extracting'
  | 'importing'
  | 'completed'
  | 'failed';

export type UsdaImportProgressPhase = ReferenceImportProgressPhase;

export const USDA_STAGE_LABELS = {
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

export type UsdaStageProgress = ReferenceStageProgress;

export {
  clampProgressPercent,
  downloadProgressPercent,
  readProgressPercent,
  readStageLabel,
};

export function importPhaseProgress(
  phase: UsdaImportProgressPhase,
): UsdaStageProgress {
  const stage = coreImportPhaseProgress(phase);
  if (phase === 'translate') {
    return { ...stage, stageLabel: USDA_STAGE_LABELS.importing };
  }
  return stage;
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
  return containsInternalImportDetail(value);
}

export function userFacingUsdaError(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (/food\.csv was found/i.test(trimmed)) {
    return 'The zip does not contain a USDA FoodData Central CSV dataset.';
  }
  if (/incomplete archive/i.test(trimmed)) {
    return 'USDA served an incomplete archive. Retry the download, or upload the official USDA zip instead.';
  }
  return userFacingReferenceImportError('USDA', value);
}
