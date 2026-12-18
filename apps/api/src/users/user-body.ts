import {
  isHouseholdRole,
  isUserRole,
  type HouseholdRole,
  type UserRole,
} from '@vita/types';
import {
  InvalidAccountBodyError,
  readOptionalPassword,
  readOptionalText,
  readRequiredText,
  requireObject,
} from './account-body.js';

export interface CreateUserBody {
  email?: string | null;
  username?: string | null;
  displayName: string;
  role: UserRole;
  householdRole?: HouseholdRole;
  password?: string;
}

export interface UpdateUserBody {
  displayName?: string;
  role?: UserRole;
}

export interface ResetPasswordBody {
  password?: string;
}

/**
 * New account. `role` is the instance role. `householdRole` is optional and
 * is stored on HouseholdMember, not copied onto User.
 * When `householdRole` is omitted, the membership uses the same value as
 * `role` so Phase 1 stays simple, and the columns stay independently updatable.
 * Unknown fields are ignored. An omitted password is generated. A blank one
 * is rejected.
 */
export function parseCreateUserBody(body: unknown): CreateUserBody {
  const record = requireObject(body, 'User body');
  return {
    email: readOptionalText(record, 'email', 'Email'),
    username: readOptionalText(record, 'username', 'Username'),
    displayName: readRequiredText(record, 'displayName', 'Display name'),
    role: readInstanceRole(record.role),
    householdRole: readHouseholdRole(record),
    password: readOptionalPassword(record),
  };
}

/** At least one of display name or instance role. Household role is not here. */
export function parseUpdateUserBody(body: unknown): UpdateUserBody {
  const record = requireObject(body, 'User body');
  const displayName =
    record.displayName === undefined
      ? undefined
      : readRequiredText(record, 'displayName', 'Display name');
  const role =
    record.role === undefined ? undefined : readInstanceRole(record.role);
  if (displayName === undefined && role === undefined) {
    throw new InvalidAccountBodyError(
      'User update needs a display name or an instance role.',
    );
  }
  return { displayName, role };
}

export function parseResetPasswordBody(body: unknown): ResetPasswordBody {
  const record = requireObject(body, 'Password body');
  return { password: readOptionalPassword(record) };
}

function readInstanceRole(value: unknown): UserRole {
  if (typeof value !== 'string' || !isUserRole(value)) {
    throw new InvalidAccountBodyError('Instance role must be ADMIN or MEMBER.');
  }
  return value;
}

function readHouseholdRole(
  record: Record<string, unknown>,
): HouseholdRole | undefined {
  if (!('householdRole' in record) || record.householdRole === undefined) {
    return undefined;
  }
  const value = record.householdRole;
  if (typeof value !== 'string' || !isHouseholdRole(value)) {
    throw new InvalidAccountBodyError(
      'Household role must be ADMIN or MEMBER.',
    );
  }
  return value;
}
