import {
  isHouseholdRole,
  isUserRole,
  type HouseholdMembership,
  type HouseholdSummary,
  type InstanceSettingRecord,
  type JsonValue,
  type UserAccount,
} from '@vita/types';

export function toUserAccount(user: {
  id: string;
  email: string | null;
  username: string | null;
  displayName: string;
  role: string;
  active: boolean;
}): UserAccount {
  if (!isUserRole(user.role)) {
    throw new Error(
      `User ${user.id} has an unknown instance role "${user.role}".`,
    );
  }
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    active: user.active,
  };
}

export function toHouseholdSummary(household: {
  id: string;
  name: string;
}): HouseholdSummary {
  return {
    id: household.id,
    name: household.name,
  };
}

export function toHouseholdMembership(membership: {
  id: string;
  userId: string;
  householdId: string;
  role: string;
}): HouseholdMembership {
  if (!isHouseholdRole(membership.role)) {
    throw new Error(
      `Membership ${membership.id} has an unknown household role "${membership.role}".`,
    );
  }
  return {
    id: membership.id,
    userId: membership.userId,
    householdId: membership.householdId,
    role: membership.role,
  };
}

export function toInstanceSettingRecord(setting: {
  key: string;
  value: unknown;
}): InstanceSettingRecord {
  return {
    key: setting.key,
    value: toJsonValue(setting.value),
  };
}

export function toJsonValue(value: unknown): JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Setting value is not valid JSON.');
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => toJsonValue(item));
  }
  if (typeof value === 'object') {
    const record: { [key: string]: JsonValue } = {};
    for (const [key, item] of Object.entries(value)) {
      record[key] = toJsonValue(item);
    }
    return record;
  }
  throw new Error('Setting value is not valid JSON.');
}
