import { describe, expect, it } from 'vitest';
import {
  backfillAccountState,
  canSignIn,
  deactivatedState,
  reactivatedState,
} from './account-state.js';

describe('account state', () => {
  it('lets only an active LOGIN_ENABLED user sign in', () => {
    expect(canSignIn({ active: true, accountState: 'LOGIN_ENABLED' })).toBe(
      true,
    );
    expect(canSignIn({ active: false, accountState: 'LOGIN_ENABLED' })).toBe(
      false,
    );
    expect(canSignIn({ active: true, accountState: 'IDENTITY_ONLY' })).toBe(
      false,
    );
    expect(canSignIn({ active: true, accountState: 'DEACTIVATED' })).toBe(
      false,
    );
    expect(canSignIn({ active: true, accountState: 'LOGIN_SUSPENDED' })).toBe(
      false,
    );
    expect(canSignIn({ active: true, accountState: 'PENDING_DELETION' })).toBe(
      false,
    );
  });

  it('backfills from active and password presence', () => {
    expect(
      backfillAccountState({ active: true, passwordHash: 'stored-hash' }),
    ).toBe('LOGIN_ENABLED');
    expect(
      backfillAccountState({ active: false, passwordHash: 'stored-hash' }),
    ).toBe('DEACTIVATED');
    expect(backfillAccountState({ active: true, passwordHash: null })).toBe(
      'IDENTITY_ONLY',
    );
    expect(backfillAccountState({ active: false, passwordHash: null })).toBe(
      'DEACTIVATED',
    );
  });

  it('keeps deactivate and reactivate aligned with the active flag', () => {
    expect(deactivatedState()).toEqual({
      active: false,
      accountState: 'DEACTIVATED',
    });
    expect(reactivatedState(true)).toEqual({
      active: true,
      accountState: 'LOGIN_ENABLED',
    });
    expect(reactivatedState(false)).toEqual({
      active: true,
      accountState: 'IDENTITY_ONLY',
    });
  });
});
