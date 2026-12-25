import { describe, expect, it } from 'vitest';
import { batchFromJobs } from './usda-overview.service.js';
import type { UsdaListedJob } from '../jobs/usda-import-queue.service.js';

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
  });

  it('returns null when no acquire job is active', () => {
    expect(
      batchFromJobs([
        listed({
          jobId: '1',
          state: 'completed',
          datasetId: 'foundation',
          datasetIndex: 1,
          phase: 'completed',
        }),
      ]),
    ).toBeNull();
  });
});

function listed(input: {
  jobId: string;
  state: string;
  datasetId: string;
  datasetIndex: number;
  phase: 'queued' | 'downloading' | 'extracting' | 'importing' | 'completed';
}): UsdaListedJob {
  return {
    jobId: input.jobId,
    name: 'usda-fdc-acquire',
    state: input.state,
    data: {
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
      message: input.phase,
      datasetId: input.datasetId,
      datasetIndex: input.datasetIndex,
      datasetCount: 2,
      importId: null,
    },
    result: null,
    error: null,
  };
}
