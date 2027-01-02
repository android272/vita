import { describe, expect, it } from 'vitest';
import { batchFromJobs } from './usda-overview.service.js';
import type { UsdaListedJob } from '../jobs/reference-import-queue.service.js';

describe('USDA overview batch', () => {
  it('shows the running dataset and the queued dataset after a refresh', () => {
    const jobs: UsdaListedJob[] = [
      listed({
        jobId: '1',
        state: 'active',
        datasetId: 'foundation',
        datasetIndex: 1,
        phase: 'downloading',
      }),
      listed({
        jobId: '2',
        state: 'waiting',
        datasetId: 'sr_legacy',
        datasetIndex: 2,
        phase: 'queued',
      }),
    ];
    const batch = batchFromJobs(jobs);
    expect(batch).not.toBeNull();
    expect(batch?.currentDatasetId).toBe('foundation');
    expect(batch?.queuedDatasetIds).toEqual(['sr_legacy']);
    expect(batch?.canStartAnother).toBe(false);
    expect(batch?.items.map((item) => item.status)).toEqual([
      'Downloading',
      'Queued',
    ]);
    expect(batch?.items.map((item) => item.progressPercent)).toEqual([5, 0]);
    expect(batch?.items.map((item) => item.stageLabel)).toEqual([
      'Downloading archive',
      'Queued',
    ]);
    expect(JSON.stringify(batch?.items)).not.toContain('/tmp/');
  });

  it('keeps last progress and a clean error when a dataset fails', () => {
    const jobs: UsdaListedJob[] = [
      listed({
        jobId: '1',
        state: 'failed',
        datasetId: 'foundation',
        datasetIndex: 1,
        phase: 'failed',
        progressPercent: 40,
        stageLabel: 'Failed',
        error:
          'USDA import of /tmp/vita-usda/extracted failed: translation failed',
      }),
      listed({
        jobId: '2',
        state: 'waiting',
        datasetId: 'sr_legacy',
        datasetIndex: 2,
        phase: 'queued',
      }),
    ];
    const batch = batchFromJobs(jobs);
    expect(batch?.items[0]).toMatchObject({
      status: 'Failed',
      progressPercent: 40,
      stageLabel: 'Failed',
      error: 'translation failed',
    });
    expect(batch?.items[0]?.message).toBe('Failed');
    expect(JSON.stringify(batch?.items[0])).not.toContain('/tmp/');
  });

  it('reports completed datasets at 100 percent with catalog-ready labels', () => {
    const jobs: UsdaListedJob[] = [
      listed({
        jobId: '1',
        state: 'completed',
        datasetId: 'foundation',
        datasetIndex: 1,
        phase: 'completed',
        progressPercent: 100,
        stageLabel: 'Completed',
      }),
      listed({
        jobId: '2',
        state: 'active',
        datasetId: 'sr_legacy',
        datasetIndex: 2,
        phase: 'importing',
        progressPercent: 75,
        stageLabel: 'Importing foods and nutrients',
      }),
    ];
    const batch = batchFromJobs(jobs);
    expect(batch?.items[0]).toMatchObject({
      status: 'Completed',
      progressPercent: 100,
      stageLabel: 'Completed',
    });
    expect(batch?.items[1]).toMatchObject({
      status: 'Importing',
      progressPercent: 75,
      stageLabel: 'Importing foods and nutrients',
    });
  });

  it('keeps the most recent finished batch so completed rows stay visible', () => {
    const batch = batchFromJobs([
      listed({
        jobId: '1',
        state: 'completed',
        datasetId: 'foundation',
        datasetIndex: 1,
        phase: 'completed',
      }),
    ]);
    expect(batch).not.toBeNull();
    expect(batch?.active).toBe(false);
    expect(batch?.canStartAnother).toBe(true);
    expect(batch?.items[0]).toMatchObject({
      status: 'Completed',
      progressPercent: 100,
      stageLabel: 'Completed',
    });
  });

  it('uses the failed progress message when the job error is not stored yet', () => {
    const batch = batchFromJobs([
      listed({
        jobId: '3',
        state: 'active',
        datasetId: 'sr_legacy',
        datasetIndex: 1,
        phase: 'failed',
        progressPercent: 40,
        stageLabel: 'Failed',
        message: 'USDA import timed out while writing the dataset.',
      }),
    ]);
    expect(batch?.items[0]).toMatchObject({
      status: 'Failed',
      progressPercent: 40,
      stageLabel: 'Failed',
      error: 'USDA import timed out while writing the dataset.',
    });
  });
});

function listed(input: {
  jobId: string;
  state: string;
  datasetId: string;
  datasetIndex: number;
  phase:
    | 'queued'
    | 'downloading'
    | 'extracting'
    | 'importing'
    | 'completed'
    | 'failed';
  progressPercent?: number;
  stageLabel?: string;
  message?: string;
  error?: string | null;
}): UsdaListedJob {
  return {
    jobId: input.jobId,
    name: 'usda-fdc-acquire',
    state: input.state,
    data: {
      sourceCode: 'USDA_FDC',
      domain: 'nutrition',
      source: 'download',
      datasetId: input.datasetId,
      datasetVersion: input.datasetId,
      downloadUrl: null,
      zipPath: null,
      workDir: '/tmp/vita',
      includeBranded: false,
      keepStaging: false,
      requestedByUserId: 'admin',
      activeHouseholdId: null,
      batchId: 'batch-1',
      datasetIndex: input.datasetIndex,
      datasetCount: 2,
    },
    progress: {
      phase: input.phase,
      message: input.message ?? input.stageLabel ?? input.phase,
      datasetId: input.datasetId,
      datasetIndex: input.datasetIndex,
      datasetCount: 2,
      importId: null,
      progressPercent: input.progressPercent ?? defaultPercent(input.phase),
      stageLabel: input.stageLabel ?? defaultLabel(input.phase),
    },
    result: null,
    error: input.error ?? null,
  };
}

function defaultPercent(
  phase:
    | 'queued'
    | 'downloading'
    | 'extracting'
    | 'importing'
    | 'completed'
    | 'failed',
): number {
  if (phase === 'queued' || phase === 'failed') {
    return 0;
  }
  if (phase === 'downloading') {
    return 5;
  }
  if (phase === 'extracting') {
    return 30;
  }
  if (phase === 'importing') {
    return 40;
  }
  return 100;
}

function defaultLabel(
  phase:
    | 'queued'
    | 'downloading'
    | 'extracting'
    | 'importing'
    | 'completed'
    | 'failed',
): string {
  if (phase === 'queued') {
    return 'Queued';
  }
  if (phase === 'downloading') {
    return 'Downloading archive';
  }
  if (phase === 'extracting') {
    return 'Extracting files';
  }
  if (phase === 'importing') {
    return 'Reading source files';
  }
  if (phase === 'failed') {
    return 'Failed';
  }
  return 'Completed';
}
