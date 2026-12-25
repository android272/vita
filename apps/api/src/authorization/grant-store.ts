import type {
  HouseholdRecordVisibility,
  OwnershipScope,
  RecordOwnership,
} from '@vita/contracts';

export const AUTHORIZATION_GRANT_STORE = Symbol('AUTHORIZATION_GRANT_STORE');

export interface LiveAccessGrant {
  id: string;
  grantorUserId: string;
  granteeUserId: string;
  ownerUserId: string | null;
  ownershipScope: OwnershipScope;
  moduleId: string;
  resourceType: string | null;
  resourceId: string | null;
  profileId: string;
  permissions: readonly string[];
  effect: 'ALLOW' | 'DENY';
  canDelegate: boolean;
}

export interface LiveManagementGrant {
  relationshipId: string;
  managerUserId: string;
  subjectUserId: string;
  status: 'ACTIVE' | 'PENDING_REVIEW' | 'REVOKED';
  canDelegate: boolean;
  moduleId: string;
  profileId: string;
  permissions: readonly string[];
  moduleCanDelegate: boolean;
}

export interface LivePrivacyController {
  householdId: string;
  moduleId: string;
  resourceType: string;
  resourceId: string;
  privacyControllerUserId: string;
  visibility: HouseholdRecordVisibility;
  selectedUserIds: readonly string[];
}

export interface LiveActor {
  userId: string;
  role: 'ADMIN' | 'MEMBER';
  accountState:
    | 'IDENTITY_ONLY'
    | 'LOGIN_ENABLED'
    | 'LOGIN_SUSPENDED'
    | 'DEACTIVATED'
    | 'PENDING_DELETION';
  active: boolean;
}

export interface GrantLookup {
  actorUserId: string;
  moduleId: string;
  permission: string;
  resourceType?: string;
  resourceId?: string;
  ownership: RecordOwnership;
}

export interface LiveGrantFacts {
  actor: LiveActor | null;
  owner: LiveActor | null;
  grants: readonly LiveAccessGrant[];
  management: readonly LiveManagementGrant[];
  privacy: LivePrivacyController | null;
}

/**
 * Loads grants from the database on every authorization check.
 * Sessions last 14 days; this store never caches those grants on the session.
 */
export interface AuthorizationGrantStore {
  load(query: GrantLookup): Promise<LiveGrantFacts>;
}

export function grantIsLive(row: {
  revokedAt: Date | null;
  deletedAt: Date | null;
}): boolean {
  return row.revokedAt === null && row.deletedAt === null;
}

export function grantMatchesResource(
  grant: {
    moduleId: string;
    resourceType: string | null;
    resourceId: string | null;
  },
  query: {
    moduleId: string;
    resourceType?: string;
    resourceId?: string;
  },
): boolean {
  if (grant.moduleId !== query.moduleId) {
    return false;
  }
  if (grant.resourceType === null && grant.resourceId === null) {
    return true;
  }
  return (
    grant.resourceType === (query.resourceType ?? null) &&
    grant.resourceId === (query.resourceId ?? null)
  );
}
