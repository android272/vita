import type { LiveActor } from './grant-store.js';

/** Login-capable adult: can sign in and solely controls their management. */
export function isLoginCapableAdult(actor: LiveActor): boolean {
  return actor.active && actor.accountState === 'LOGIN_ENABLED';
}

export function isServerAdmin(actor: LiveActor): boolean {
  return actor.role === 'ADMIN';
}

/**
 * Personal sharing is controlled by the owner. A server admin cannot grant
 * themselves or anyone else access to another user's personal data.
 */
export function canSharePersonalData(
  actor: LiveActor,
  ownerUserId: string,
): boolean {
  if (actor.userId === ownerUserId) {
    return true;
  }
  return false;
}

/**
 * Login-capable adults solely control management of their personal data.
 * IDENTITY_ONLY subjects cannot grant; initial managers are provisioned.
 */
export function canControlManagement(
  actor: LiveActor,
  subject: LiveActor,
): boolean {
  if (isLoginCapableAdult(subject)) {
    return actor.userId === subject.userId;
  }
  return false;
}

export function permissionsExceed(
  requested: readonly string[],
  held: readonly string[],
): boolean {
  const allowed = new Set(held);
  return requested.some((permission) => !allowed.has(permission));
}
