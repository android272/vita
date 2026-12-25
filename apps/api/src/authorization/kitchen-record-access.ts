import type {
  HouseholdRecordVisibility,
  OwnershipScope,
  RecordOwnership,
  RecordSensitivity,
} from '@vita/contracts';
import type { AuthorizationService } from './authorization.service.js';
import { selectAuthorizedRecords } from './bulk-authorization.js';

export const RECIPE_RESOURCE = 'recipe';
export const PANTRY_ITEM_RESOURCE = 'pantry-item';
export const MEAL_PLAN_ENTRY_RESOURCE = 'meal-plan-entry';
export const FOOD_LOG_ENTRY_RESOURCE = 'food-log-entry';

export interface HouseholdPrivacyRecord {
  id: string;
  householdId: string;
  createdById?: string | null;
  createdBy?: string;
  ownershipScope?: OwnershipScope;
  visibility?: HouseholdRecordVisibility;
  privacyControllerUserId?: string | null;
  selectedUserIds?: readonly string[];
  sensitivity?: RecordSensitivity;
}

export interface PersonalFoodLogRecord {
  id: string;
  householdId: string;
  userId: string;
  ownershipScope?: OwnershipScope;
  sensitivity?: RecordSensitivity;
}

export function householdRecordOwnership(
  record: HouseholdPrivacyRecord,
): RecordOwnership {
  const controller =
    record.privacyControllerUserId?.trim() ||
    record.createdById?.trim() ||
    record.createdBy?.trim() ||
    undefined;
  return {
    scope: 'HOUSEHOLD',
    householdId: record.householdId,
    visibility: record.visibility ?? 'HOUSEHOLD',
    ...(controller === undefined
      ? {}
      : { privacyControllerUserId: controller }),
    ...(record.selectedUserIds === undefined
      ? {}
      : { selectedUserIds: record.selectedUserIds }),
    sensitivity: record.sensitivity ?? 'STANDARD',
  };
}

export function foodLogRecordOwnership(
  record: PersonalFoodLogRecord,
): RecordOwnership {
  const sensitivity = record.sensitivity ?? 'STANDARD';
  if (record.ownershipScope === 'HOUSEHOLD') {
    return { scope: 'HOUSEHOLD', householdId: record.householdId, sensitivity };
  }
  return { scope: 'PERSONAL', ownerUserId: record.userId, sensitivity };
}

export async function canAccessRecord(
  authorization: AuthorizationService,
  input: {
    userId: string;
    householdId: string;
    moduleId: string;
    permission: string;
    resourceType: string;
    resourceId: string;
    ownership: RecordOwnership;
  },
): Promise<boolean> {
  const decision = await authorization.authorize(
    {
      userId: input.userId,
      householdId: input.householdId,
      moduleId: input.moduleId,
      permission: input.permission,
      resource: { type: input.resourceType, id: input.resourceId },
      ownership: input.ownership,
    },
    { activeHouseholdId: input.householdId },
  );
  return decision.allowed;
}

export async function filterHouseholdRecords<T extends HouseholdPrivacyRecord>(
  authorization: AuthorizationService,
  input: {
    userId: string;
    householdId: string;
    moduleId: string;
    permission: string;
    resourceType: string;
    records: readonly T[];
  },
): Promise<T[]> {
  return selectAuthorizedRecords(input.records, (record) =>
    canAccessRecord(authorization, {
      userId: input.userId,
      householdId: input.householdId,
      moduleId: input.moduleId,
      permission: input.permission,
      resourceType: input.resourceType,
      resourceId: record.id,
      ownership: householdRecordOwnership(record),
    }),
  );
}

export async function filterFoodLogRecords<T extends PersonalFoodLogRecord>(
  authorization: AuthorizationService,
  input: {
    userId: string;
    householdId: string;
    permission: string;
    records: readonly T[];
  },
): Promise<T[]> {
  return selectAuthorizedRecords(input.records, (record) =>
    canAccessRecord(authorization, {
      userId: input.userId,
      householdId: input.householdId,
      moduleId: 'food-log',
      permission: input.permission,
      resourceType: FOOD_LOG_ENTRY_RESOURCE,
      resourceId: record.id,
      ownership: foodLogRecordOwnership(record),
    }),
  );
}

export async function assertCanAccessRecord(
  authorization: AuthorizationService,
  input: {
    userId: string;
    householdId: string;
    moduleId: string;
    permission: string;
    resourceType: string;
    resourceId: string;
    ownership: RecordOwnership;
  },
): Promise<void> {
  const allowed = await canAccessRecord(authorization, input);
  if (!allowed) {
    throw new RecordHiddenError();
  }
}

/** Hidden or missing records share this error so callers can map it to 404. */
export class RecordHiddenError extends Error {
  constructor() {
    super('Record was not found.');
    this.name = 'RecordHiddenError';
  }
}
