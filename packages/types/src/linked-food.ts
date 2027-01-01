export const LINKED_FOOD_SOURCES = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
] as const;

export type LinkedFoodSource = (typeof LINKED_FOOD_SOURCES)[number];

export interface LinkedFoodRebuildResult {
  linkedFoodCount: number;
  rebuiltCount: number;
  unchangedCount: number;
  unavailableCount: number;
}

export interface LinkedFoodRebuildStatus {
  state: 'idle' | 'running' | 'succeeded' | 'failed';
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  result: LinkedFoodRebuildResult | null;
}

export interface LinkedFoodAdminStatus {
  priority: LinkedFoodSource[];
  withdrawnSources: LinkedFoodSource[];
  linkedFoodCount: number;
  lastRebuild: LinkedFoodRebuildStatus | null;
}

export interface LinkedFoodQueuedRebuild {
  jobId: string;
  state: 'queued';
}

export interface LinkedFoodRebuildJobStatus {
  jobId: string;
  state: string;
  result: LinkedFoodRebuildResult | null;
  error: string | null;
}
