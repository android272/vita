/**
 * Permission contract (docs/MODULES.md section 8).
 * A module declares ids. It does not implement a role system.
 * `AuthorizationService` is a later wave. Until it exists, do not add a
 * module-local checker. Phase 1 records these ids and does not evaluate them.
 */
export interface PermissionContract {
  permissions: readonly string[];
}

export interface PermissionResource {
  type: string;
  id: string;
}

/** The only authorization check, once `AuthorizationService` exists. */
export interface AuthorizationRequest {
  userId: string;
  householdId: string | null;
  moduleId: string;
  permission: string;
  resource?: PermissionResource;
}
