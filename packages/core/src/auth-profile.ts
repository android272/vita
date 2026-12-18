import {
  isHouseholdRole,
  isUserRole,
  type AuthProfile,
  type HouseholdMembership,
  type HouseholdSummary,
  type UserAccount,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

/**
 * Reads an auth profile field by field.
 * A password or password hash in the payload is a server bug and is rejected.
 */
export function parseAuthProfile(
  value: unknown,
  url: string,
  status: number,
): AuthProfile {
  const record = objectRecord(value, url, status, 'Auth response');
  rejectSecretFields(record, url, status, 'Auth response');
  const userRecord = objectRecord(record.user, url, status, 'Auth user');
  rejectSecretFields(userRecord, url, status, 'Auth user');

  const activeHousehold = parseHousehold(record.activeHousehold, url, status);
  const householdRole = parseRole(record.householdRole, url, status);

  if (activeHousehold === null && householdRole !== null) {
    throw new ApiClientError(
      'Auth response set a household role without an active household.',
      { status, url },
    );
  }
  if (activeHousehold !== null && householdRole === null) {
    throw new ApiClientError(
      'Auth response set an active household without a household role.',
      { status, url },
    );
  }

  return {
    user: parseUser(userRecord, url, status),
    activeHousehold,
    householdRole,
    memberships: parseMemberships(record.memberships, url, status),
  };
}

function parseUser(
  record: Record<string, unknown>,
  url: string,
  status: number,
): UserAccount {
  const role = record.role;
  if (typeof role !== 'string' || !isUserRole(role)) {
    throw new ApiClientError('Auth user role must be ADMIN or MEMBER.', {
      status,
      url,
    });
  }
  if (typeof record.active !== 'boolean') {
    throw new ApiClientError('Auth user active must be a boolean.', {
      status,
      url,
    });
  }
  return {
    id: requiredId(record.id, url, status, 'Auth user id'),
    email: optionalIdentity(record.email, url, status, 'email'),
    username: optionalIdentity(record.username, url, status, 'username'),
    displayName: requiredText(
      record.displayName,
      url,
      status,
      'Auth user displayName',
    ),
    role,
    active: record.active,
  };
}

function parseHousehold(
  value: unknown,
  url: string,
  status: number,
): HouseholdSummary | null {
  if (value === null) {
    return null;
  }
  const record = objectRecord(value, url, status, 'Active household');
  return {
    id: requiredId(record.id, url, status, 'Active household id'),
    name: requiredText(record.name, url, status, 'Active household name'),
  };
}

function parseRole(
  value: unknown,
  url: string,
  status: number,
): AuthProfile['householdRole'] {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || !isHouseholdRole(value)) {
    throw new ApiClientError(
      'Auth household role must be ADMIN, MEMBER, or null.',
      { status, url },
    );
  }
  return value;
}

function parseMemberships(
  value: unknown,
  url: string,
  status: number,
): HouseholdMembership[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError('Auth memberships must be an array.', {
      status,
      url,
    });
  }
  return value.map((entry, index) => {
    const record = objectRecord(entry, url, status, `Auth membership ${index}`);
    const role = record.role;
    if (typeof role !== 'string' || !isHouseholdRole(role)) {
      throw new ApiClientError(
        `Auth membership ${index} role must be ADMIN or MEMBER.`,
        { status, url },
      );
    }
    return {
      id: requiredId(record.id, url, status, `Auth membership ${index} id`),
      userId: requiredId(
        record.userId,
        url,
        status,
        `Auth membership ${index} userId`,
      ),
      householdId: requiredId(
        record.householdId,
        url,
        status,
        `Auth membership ${index} householdId`,
      ),
      role,
    };
  });
}

function rejectSecretFields(
  record: Record<string, unknown>,
  url: string,
  status: number,
  label: string,
): void {
  if ('password' in record || 'passwordHash' in record) {
    throw new ApiClientError(`${label} included a password field.`, {
      status,
      url,
    });
  }
}

function objectRecord(
  value: unknown,
  url: string,
  status: number,
  label: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiClientError(`${label} must be an object.`, { status, url });
  }
  return value as Record<string, unknown>;
}

function requiredId(
  value: unknown,
  url: string,
  status: number,
  label: string,
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiClientError(`${label} must be a non-empty string.`, {
      status,
      url,
    });
  }
  return value;
}

function requiredText(
  value: unknown,
  url: string,
  status: number,
  label: string,
): string {
  return requiredId(value, url, status, label);
}

function optionalIdentity(
  value: unknown,
  url: string,
  status: number,
  label: string,
): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiClientError(`Auth user ${label} must be a string or null.`, {
      status,
      url,
    });
  }
  return value;
}
