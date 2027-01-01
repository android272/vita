import {
  LINKED_FOOD_SOURCES,
  type LinkedFoodAdminStatus,
  type LinkedFoodQueuedRebuild,
  type LinkedFoodRebuildJobStatus,
  type LinkedFoodRebuildResult,
  type LinkedFoodSource,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

export function parseLinkedFoodAdminStatus(
  value: unknown,
  url: string,
  status: number,
): LinkedFoodAdminStatus {
  const label = 'GET /nutrition/linked-foods';
  if (!isRecord(value)) {
    throw new ApiClientError(`${label} returned a body that is not status.`, {
      status,
      url,
    });
  }
  return {
    priority: readSources(value.priority, 'priority', label, url, status),
    withdrawnSources: readSources(
      value.withdrawnSources,
      'withdrawnSources',
      label,
      url,
      status,
    ),
    linkedFoodCount: readCount(
      value.linkedFoodCount,
      'linkedFoodCount',
      label,
      url,
      status,
    ),
    lastRebuild: readLastRebuild(value.lastRebuild, label, url, status),
  };
}

export function parseLinkedFoodQueuedRebuild(
  value: unknown,
  url: string,
  status: number,
): LinkedFoodQueuedRebuild {
  const label = 'POST /nutrition/linked-foods/rebuild';
  if (!isRecord(value) || typeof value.jobId !== 'string') {
    throw new ApiClientError(`${label} returned a body that is not a job.`, {
      status,
      url,
    });
  }
  return { jobId: value.jobId, state: 'queued' };
}

export function parseLinkedFoodRebuildJobStatus(
  value: unknown,
  url: string,
  status: number,
): LinkedFoodRebuildJobStatus {
  const label = 'GET /nutrition/linked-foods/rebuild/:jobId';
  if (
    !isRecord(value) ||
    typeof value.jobId !== 'string' ||
    typeof value.state !== 'string'
  ) {
    throw new ApiClientError(`${label} returned a body that is not a job.`, {
      status,
      url,
    });
  }
  return {
    jobId: value.jobId,
    state: value.state,
    result: readResult(value.result),
    error: typeof value.error === 'string' ? value.error : null,
  };
}

function readSources(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): LinkedFoodSource[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  return value.map((entry) => {
    if (
      typeof entry !== 'string' ||
      !(LINKED_FOOD_SOURCES as readonly string[]).includes(entry)
    ) {
      throw new ApiClientError(`${label} returned an invalid ${field}.`, {
        status,
        url,
      });
    }
    return entry as LinkedFoodSource;
  });
}

function readCount(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  return value;
}

function readLastRebuild(
  value: unknown,
  label: string,
  url: string,
  status: number,
): LinkedFoodAdminStatus['lastRebuild'] {
  if (value === null) {
    return null;
  }
  if (!isRecord(value) || typeof value.state !== 'string') {
    throw new ApiClientError(`${label} returned an invalid lastRebuild.`, {
      status,
      url,
    });
  }
  return {
    state: value.state as NonNullable<
      LinkedFoodAdminStatus['lastRebuild']
    >['state'],
    startedAt: typeof value.startedAt === 'string' ? value.startedAt : null,
    finishedAt: typeof value.finishedAt === 'string' ? value.finishedAt : null,
    error: typeof value.error === 'string' ? value.error : null,
    result: readResult(value.result),
  };
}

function readResult(value: unknown): LinkedFoodRebuildResult | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (!isRecord(value)) {
    return null;
  }
  return {
    linkedFoodCount: Number(value.linkedFoodCount ?? 0),
    rebuiltCount: Number(value.rebuiltCount ?? 0),
    unchangedCount: Number(value.unchangedCount ?? 0),
    unavailableCount: Number(value.unavailableCount ?? 0),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
