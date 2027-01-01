export const LINKED_FOOD_QUEUE_NAME = 'linked-food-rebuild';
export const LINKED_FOOD_REBUILD_JOB_NAME = 'rebuild';

export interface LinkedFoodRebuildJobData {
  linkedFoodId: string | null;
  requestedByUserId: string;
  activeHouseholdId: string | null;
}

export function parseLinkedFoodRebuildJobData(
  data: unknown,
): LinkedFoodRebuildJobData {
  if (typeof data !== 'object' || data === null) {
    throw new Error('Linked food rebuild job data is missing.');
  }
  const record = data as Record<string, unknown>;
  if (typeof record.requestedByUserId !== 'string') {
    throw new Error('Linked food rebuild job needs requestedByUserId.');
  }
  const linkedFoodId =
    record.linkedFoodId === null || record.linkedFoodId === undefined
      ? null
      : record.linkedFoodId;
  if (linkedFoodId !== null && typeof linkedFoodId !== 'string') {
    throw new Error('Linked food rebuild job linkedFoodId is invalid.');
  }
  const activeHouseholdId =
    record.activeHouseholdId === null || record.activeHouseholdId === undefined
      ? null
      : record.activeHouseholdId;
  if (activeHouseholdId !== null && typeof activeHouseholdId !== 'string') {
    throw new Error('Linked food rebuild job activeHouseholdId is invalid.');
  }
  return {
    linkedFoodId,
    requestedByUserId: record.requestedByUserId,
    activeHouseholdId,
  };
}
