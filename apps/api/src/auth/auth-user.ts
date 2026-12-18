import { UnauthorizedException } from '@nestjs/common';
import type {
  AuthProfile,
  HouseholdMembership,
  HouseholdRole,
  HouseholdSummary,
  UserRole,
} from '@vita/types';
import { isUserRole } from '@vita/types';

/**
 * User attached to a request after the session cookie is accepted.
 * `role` is the instance role. `householdRole` is the role in the active household.
 */
export interface AuthenticatedUser {
  id: string;
  email: string | null;
  username: string | null;
  displayName: string;
  role: UserRole;
  active: true;
  sessionId: string;
  activeHousehold: HouseholdSummary | null;
  householdRole: HouseholdRole | null;
  memberships: HouseholdMembership[];
}

export function isAuthenticatedUser(
  value: unknown,
): value is AuthenticatedUser {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.sessionId === 'string' &&
    typeof record.role === 'string' &&
    isUserRole(record.role) &&
    record.active === true
  );
}

export function requireAuthenticatedUser(request: {
  user?: unknown;
}): AuthenticatedUser {
  if (!isAuthenticatedUser(request.user)) {
    throw new UnauthorizedException('Authentication is required.');
  }
  return request.user;
}

/** Public session view. The password hash is not copied. */
export function toAuthProfile(user: AuthenticatedUser): AuthProfile {
  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      active: user.active,
    },
    activeHousehold: user.activeHousehold,
    householdRole: user.householdRole,
    memberships: user.memberships,
  };
}
