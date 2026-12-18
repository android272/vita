import { describe, expect, it } from 'vitest';
import {
  toHouseholdSummary,
  toInstanceSettingRecord,
  toJsonValue,
  toUserAccount,
} from './user-account.js';

describe('account views', () => {
  it('omits the password hash from a user account', () => {
    const stored = {
      id: '00000000-0000-4000-8000-000000000001',
      email: 'ada@example.com',
      username: 'ada',
      displayName: 'Ada',
      role: 'ADMIN',
      active: true,
      passwordHash: 'stored-hash-value',
    };
    const account = toUserAccount(stored);

    expect(account).toEqual({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'ada@example.com',
      username: 'ada',
      displayName: 'Ada',
      role: 'ADMIN',
      active: true,
    });
    expect(account).not.toHaveProperty('passwordHash');
  });

  it('rejects an unknown stored role', () => {
    expect(() =>
      toUserAccount({
        id: '00000000-0000-4000-8000-000000000001',
        email: null,
        username: 'ada',
        displayName: 'Ada',
        role: 'admin',
        active: true,
      }),
    ).toThrow(/unknown role/);
  });

  it('returns the household name without the singleton column', () => {
    const stored = {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Ada household',
      singleton: 'ONLY',
    };
    const summary = toHouseholdSummary(stored);

    expect(summary).toEqual({
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Ada household',
    });
  });

  it('copies a JSON setting value', () => {
    expect(
      toInstanceSettingRecord({
        key: 'unitSystem',
        value: { system: 'metric', flags: [true, null] },
      }),
    ).toEqual({
      key: 'unitSystem',
      value: { system: 'metric', flags: [true, null] },
    });
    expect(toJsonValue('imperial')).toBe('imperial');
    expect(() => toJsonValue(undefined)).toThrow(/not valid JSON/);
    expect(() => toJsonValue(Number.NaN)).toThrow(/not valid JSON/);
  });
});
