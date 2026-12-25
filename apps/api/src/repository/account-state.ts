import type { UserAccountState } from '../generated/prisma/client.js';

/**
 * Phase 1 sign-in still requires User.active. LOGIN_ENABLED is the only
 * account state that can open a session. IDENTITY_ONLY and the later
 * lifecycle states cannot sign in.
 */
export function canSignIn(user: {
  active: boolean;
  accountState: UserAccountState;
}): boolean {
  return user.active && user.accountState === 'LOGIN_ENABLED';
}

/** Account state written when an admin deactivates a member. */
export function deactivatedState(): {
  active: false;
  accountState: 'DEACTIVATED';
} {
  return { active: false, accountState: 'DEACTIVATED' };
}

/**
 * Account state restored when an admin reactivates a member.
 * A person with a password credential returns to LOGIN_ENABLED.
 * A person with no credential returns to IDENTITY_ONLY.
 */
export function reactivatedState(hasPasswordCredential: boolean): {
  active: true;
  accountState: 'LOGIN_ENABLED' | 'IDENTITY_ONLY';
} {
  return {
    active: true,
    accountState: hasPasswordCredential ? 'LOGIN_ENABLED' : 'IDENTITY_ONLY',
  };
}

/**
 * Backfill rule used by the identity migration.
 * Inactive users become DEACTIVATED. Active users with a password become
 * LOGIN_ENABLED. Active users with no password become IDENTITY_ONLY.
 */
export function backfillAccountState(input: {
  active: boolean;
  passwordHash: string | null;
}): UserAccountState {
  if (!input.active) {
    return 'DEACTIVATED';
  }
  if (input.passwordHash !== null && input.passwordHash.trim() !== '') {
    return 'LOGIN_ENABLED';
  }
  return 'IDENTITY_ONLY';
}
