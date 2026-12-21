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
}
