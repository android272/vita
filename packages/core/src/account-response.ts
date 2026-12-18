import {
  isHouseholdRole,
  isUserRole,
  type CreatedUserResult,
  type HouseholdMembership,
  type HouseholdSummary,
  type PasswordResetResult,
  type SetupResult,
  type SetupStatus,
  type UserAccount,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

export function parseSetupStatus(
  value: unknown,
  url: string,
  status: number,
): SetupStatus {
  const record = objectRecord(value, url, status, 'Setup status');
  if (typeof record.complete !== 'boolean') {
    throw new ApiClientError('Setup status complete must be a boolean.', {
      status,
      url,
    });
  }
  return { complete: record.complete };
}

export function parseSetupResult(
  value: unknown,
  url: string,
  status: number,
): SetupResult {
  const record = objectRecord(value, url, status, 'Setup response');
  rejectHash(record, url, status, 'Setup response');
  const result: SetupResult = {
    user: parseUserAccount(record.user, url, status, 'Setup user'),
    household: parseHousehold(record.household, url, status, 'Setup household'),
    membership: parseMembership(
      record.membership,
      url,
      status,
      'Setup membership',
    ),
  };
  const password = readIssuedPassword(record, url, status, 'Setup response');
  if (password !== undefined) {
    result.password = password;
  }
  return result;
}

export function parseCreatedUser(
  value: unknown,
  url: string,
  status: number,
): CreatedUserResult {
  const record = objectRecord(value, url, status, 'Created user');
  rejectHash(record, url, status, 'Created user');
  const result: CreatedUserResult = {
    user: parseUserAccount(record.user, url, status, 'Created user'),
    membership: parseMembership(
      record.membership,
      url,
      status,
      'Created user membership',
    ),
  };
  const password = readIssuedPassword(record, url, status, 'Created user');
  if (password !== undefined) {
    result.password = password;
  }
  return result;
}

export function parsePasswordReset(
  value: unknown,
  url: string,
  status: number,
): PasswordResetResult {
  const record = objectRecord(value, url, status, 'Password reset');
  rejectHash(record, url, status, 'Password reset');
  const result: PasswordResetResult = {
    user: parseUserAccount(record.user, url, status, 'Password reset user'),
  };
  const password = readIssuedPassword(record, url, status, 'Password reset');
  if (password !== undefined) {
    result.password = password;
  }
  return result;
}

export function parseUserList(
  value: unknown,
  url: string,
  status: number,
): UserAccount[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError('GET /users did not return a list.', {
      status,
      url,
    });
  }
  return value.map((entry, index) =>
    parseUserAccount(entry, url, status, `User ${index}`),
  );
}

export function parseUserAccount(
  value: unknown,
  url: string,
  status: number,
  label: string,
): UserAccount {
  const record = objectRecord(value, url, status, label);
  rejectHash(record, url, status, label);
  if ('password' in record) {
    throw new ApiClientError(`${label} included a password field.`, {
      status,
      url,
    });
  }
  const role = record.role;
  if (typeof role !== 'string' || !isUserRole(role)) {
    throw new ApiClientError(`${label} role must be ADMIN or MEMBER.`, {
      status,
      url,
    });
  }
  if (typeof record.active !== 'boolean') {
    throw new ApiClientError(`${label} active must be a boolean.`, {
      status,
      url,
    });
  }
  return {
    id: requiredText(record.id, url, status, `${label} id`),
    email: optionalText(record.email, url, status, `${label} email`),
    username: optionalText(record.username, url, status, `${label} username`),
    displayName: requiredText(
      record.displayName,
      url,
      status,
      `${label} displayName`,
    ),
    role,
    active: record.active,
  };
}

function parseHousehold(
  value: unknown,
  url: string,
  status: number,
  label: string,
): HouseholdSummary {
  const record = objectRecord(value, url, status, label);
  return {
    id: requiredText(record.id, url, status, `${label} id`),
    name: requiredText(record.name, url, status, `${label} name`),
  };
}

function parseMembership(
  value: unknown,
  url: string,
  status: number,
  label: string,
): HouseholdMembership {
  const record = objectRecord(value, url, status, label);
  const role = record.role;
  if (typeof role !== 'string' || !isHouseholdRole(role)) {
    throw new ApiClientError(`${label} role must be ADMIN or MEMBER.`, {
      status,
      url,
    });
  }
  return {
    id: requiredText(record.id, url, status, `${label} id`),
    userId: requiredText(record.userId, url, status, `${label} userId`),
    householdId: requiredText(
      record.householdId,
      url,
      status,
      `${label} householdId`,
    ),
    role,
  };
}

function readIssuedPassword(
  record: Record<string, unknown>,
  url: string,
  status: number,
  label: string,
): string | undefined {
  if (!('password' in record) || record.password === undefined) {
    return undefined;
  }
  if (typeof record.password !== 'string' || record.password === '') {
    throw new ApiClientError(
      `${label} password must be a non-empty string when present.`,
      { status, url },
    );
  }
  return record.password;
}

function rejectHash(
  record: Record<string, unknown>,
  url: string,
  status: number,
  label: string,
): void {
  if ('passwordHash' in record) {
    throw new ApiClientError(`${label} included a password hash.`, {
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

function requiredText(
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

function optionalText(
  value: unknown,
  url: string,
  status: number,
  label: string,
): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiClientError(`${label} must be a string or null.`, {
      status,
      url,
    });
  }
  return value;
}
