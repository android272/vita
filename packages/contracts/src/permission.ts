/**
 * Permission contract (docs/MODULES.md section 8).
 * A module declares ids. It does not implement a role system.
 * `AuthorizationService` in the API evaluates these ids.
 * Do not add a module-local checker.
 */
export interface PermissionContract {
  permissions: readonly string[];
}

export interface PermissionResource {
  type: string;
  id: string;
}

/** Locked ownership scopes. Collaboration is not a third owner type. */
export const OWNERSHIP_SCOPES = ['PERSONAL', 'HOUSEHOLD'] as const;
export type OwnershipScope = (typeof OWNERSHIP_SCOPES)[number];

export const HOUSEHOLD_RECORD_VISIBILITIES = [
  'HOUSEHOLD',
  'PRIVATE',
  'SELECTED_USERS',
] as const;
export type HouseholdRecordVisibility =
  (typeof HOUSEHOLD_RECORD_VISIBILITIES)[number];

/**
 * Optional record ownership for a Core v2 check.
 * Call sites that omit this keep the household collaborative default
 * until the module adopts Core v2.
 */
export interface RecordOwnership {
  scope: OwnershipScope;
  ownerUserId?: string;
  householdId?: string;
  privacyControllerUserId?: string;
  visibility?: HouseholdRecordVisibility;
  selectedUserIds?: readonly string[];
  /** Record-level Standard or Sensitive. Omitted means Standard. */
  sensitivity?: 'STANDARD' | 'SENSITIVE';
}

/**
 * Input to `AuthorizationService.authorize`.
 * The API fills `userId` and `householdId` from the server session.
 */
export interface AuthorizationRequest {
  userId: string;
  householdId: string | null;
  moduleId: string;
  permission: string;
  resource?: PermissionResource;
  ownership?: RecordOwnership;
  sensitivity?: 'STANDARD' | 'SENSITIVE';
}
