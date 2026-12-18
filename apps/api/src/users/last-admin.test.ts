import { describe, expect, it } from 'vitest';
import { LastActiveAdminError, removesLastActiveAdmin } from './last-admin.js';

describe('removesLastActiveAdmin', () => {
  it('blocks demoting or deactivating the only active admin', () => {
    expect(
      removesLastActiveAdmin({
        activeAdminCount: 1,
        targetIsActiveAdmin: true,
        remainsActiveAdmin: false,
      }),
    ).toBe(true);
    expect(
      removesLastActiveAdmin({
        activeAdminCount: 0,
        targetIsActiveAdmin: true,
        remainsActiveAdmin: false,
      }),
    ).toBe(true);
  });

  it('allows a display-name change, a second admin, and a member', () => {
    expect(
      removesLastActiveAdmin({
        activeAdminCount: 1,
        targetIsActiveAdmin: true,
        remainsActiveAdmin: true,
      }),
    ).toBe(false);
    expect(
      removesLastActiveAdmin({
        activeAdminCount: 2,
        targetIsActiveAdmin: true,
        remainsActiveAdmin: false,
      }),
    ).toBe(false);
    expect(
      removesLastActiveAdmin({
        activeAdminCount: 1,
        targetIsActiveAdmin: false,
        remainsActiveAdmin: false,
      }),
    ).toBe(false);
  });

  it('rejects a count that is not a whole number', () => {
    expect(() =>
      removesLastActiveAdmin({
        activeAdminCount: 1.5,
        targetIsActiveAdmin: true,
        remainsActiveAdmin: false,
      }),
    ).toThrow(/Active admin count is invalid/);
  });
});

describe('LastActiveAdminError', () => {
  it('names demotion and deactivation separately', () => {
    expect(new LastActiveAdminError('demote').message).toMatch(/demoted/);
    expect(new LastActiveAdminError('deactivate').message).toMatch(
      /deactivated/,
    );
  });
});
