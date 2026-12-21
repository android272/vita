import { describe, expect, it } from 'vitest';
import {
  HOUSEHOLD_ROLES,
  isHouseholdRole,
  isUnitSystem,
  isUserRole,
  UNIT_SYSTEMS,
  USER_ROLES,
  VITA_SERVICE_NAME,
  type HouseholdMembership,
  type HouseholdSummary,
  type InstanceSettingRecord,
  type ModuleAvailabilityState,
  type ModuleDisabledState,
  type ModuleHiddenState,
  type ModuleLockedState,
  type ModuleSummary,
  type AuthProfile,
  type CreatedUserResult,
  type SetupResult,
  type SetupStatus,
  type UserAccount,
} from './index.js';

describe('VITA_SERVICE_NAME', () => {
  it('names the Vita service', () => {
    expect(VITA_SERVICE_NAME).toBe('vita');
  });
});

describe('module availability states', () => {
  it('keeps Disabled, Locked, and Hidden as different types', () => {
    const disabled: ModuleDisabledState = {
      kind: 'disabled',
      moduleId: 'recipes',
      enabled: false,
    };
    const locked: ModuleLockedState = {
      kind: 'locked',
      userId: 'user-1',
      householdId: 'household-1',
      moduleId: 'recipes',
      locked: true,
    };
    const hidden: ModuleHiddenState = {
      kind: 'hidden',
      userId: 'user-1',
      householdId: 'household-1',
      moduleId: 'recipes',
      hidden: true,
    };
    const states: ModuleAvailabilityState[] = [disabled, locked, hidden];

    expect(states.map((state) => state.kind)).toEqual([
      'disabled',
      'locked',
      'hidden',
    ]);
    expect('locked' in disabled).toBe(false);
    expect('hidden' in disabled).toBe(false);
    expect('enabled' in locked).toBe(false);
    expect('enabled' in hidden).toBe(false);
  });
});

describe('ModuleSummary', () => {
  it('includes the instance enabled flag and an empty permission list', () => {
    const summary: ModuleSummary = {
      id: 'sample',
      name: 'Sample',
      description: 'Reference module.',
      version: '0.0.0',
      permissions: [],
      enabled: false,
    };

    expect(summary.enabled).toBe(false);
    expect(summary.permissions).toEqual([]);
  });
});

describe('UserAccount', () => {
  it('keeps the instance role distinct from the household role', () => {
    expect(USER_ROLES).toEqual(['ADMIN', 'MEMBER']);
    expect(HOUSEHOLD_ROLES).toEqual(['ADMIN', 'MEMBER']);
    expect(isUserRole('ADMIN')).toBe(true);
    expect(isUserRole('MEMBER')).toBe(true);
    expect(isUserRole('admin')).toBe(false);
    expect(isHouseholdRole('ADMIN')).toBe(true);
    expect(isHouseholdRole('member')).toBe(false);
  });

  it('describes an account without a password hash', () => {
    const account: UserAccount = {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'ada@example.com',
      username: null,
      displayName: 'Ada',
      role: 'ADMIN',
      active: true,
    };
    const household: HouseholdSummary = {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Ada household',
    };
    const membership: HouseholdMembership = {
      id: '00000000-0000-4000-8000-000000000003',
      userId: account.id,
      householdId: household.id,
      role: 'MEMBER',
    };
    const setting: InstanceSettingRecord = {
      key: 'unitSystem',
      value: 'metric',
    };

    const profile: AuthProfile = {
      user: account,
      activeHousehold: household,
      householdRole: 'MEMBER',
      memberships: [membership],
    };

    expect(account.role).toBe('ADMIN');
    expect(account).not.toHaveProperty('passwordHash');
    expect(profile.user.role).toBe('ADMIN');
    expect(profile.householdRole).toBe('MEMBER');
    expect(profile).not.toHaveProperty('passwordHash');
    expect(membership.role).toBe('MEMBER');
    expect(household.name).toBe('Ada household');
    expect(setting.value).toBe('metric');

    const status: SetupStatus = { complete: false };
    const setup: SetupResult = {
      user: account,
      household,
      membership: { ...membership, role: 'ADMIN' },
    };
    const created: CreatedUserResult = {
      user: { ...account, role: 'MEMBER' },
      membership,
      password: 'issued-once',
    };
    expect(status.complete).toBe(false);
    expect(setup.membership.role).toBe('ADMIN');
    expect(setup.password).toBeUndefined();
    expect(created.user.role).toBe('MEMBER');
    expect(created.membership.role).toBe('MEMBER');
    expect(created.password).toBe('issued-once');
  });
});

describe('UnitSystem', () => {
  it('is IMPERIAL or METRIC', () => {
    expect(UNIT_SYSTEMS).toEqual(['IMPERIAL', 'METRIC']);
    expect(isUnitSystem('IMPERIAL')).toBe(true);
    expect(isUnitSystem('METRIC')).toBe(true);
    expect(isUnitSystem('imperial')).toBe(false);
    expect(isUnitSystem('metric')).toBe(false);
  });
});
