import { isHouseholdRole, type HouseholdRole } from '@vita/types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class InvalidHouseholdRoleError extends Error {
  constructor() {
    super('Household role must be ADMIN or MEMBER.');
    this.name = 'InvalidHouseholdRoleError';
  }
}

export class InvalidHouseholdIdError extends Error {
  constructor() {
    super('Household id must be a UUID.');
    this.name = 'InvalidHouseholdIdError';
  }
}

/** Household membership role. This is not the instance role on User.role. */
export function requireHouseholdRole(role: HouseholdRole): HouseholdRole {
  if (!isHouseholdRole(role)) {
    throw new InvalidHouseholdRoleError();
  }
  return role;
}

export function requireHouseholdId(id: string): string {
  const trimmed = id.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    throw new InvalidHouseholdIdError();
  }
  return trimmed;
}
