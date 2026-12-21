import { Inject, Injectable } from '@nestjs/common';
import type { AuthorizationRequest } from '@vita/contracts';
import {
  denyAuthorization,
  type AuthorizationDecision,
} from './authorization-decision.js';
import {
  SHOPPING_ITEM_RESOURCE,
  SHOPPING_VISIBILITY,
  type ShoppingItemVisibility,
} from './shopping-visibility.js';

/**
 * Facts the Phase 1 policy needs. Ports load these. The policy does not
 * read the database, so a later grant/deny policy can replace this class
 * without changing callers.
 */
export interface OpenHouseholdFacts {
  request: AuthorizationRequest;
  /** Active household on the server session. Null when the session has none. */
  activeHouseholdId: string | null;
  /**
   * Household id the client sent.
   * Omit the property when the client did not send one.
   */
  clientHouseholdId?: string;
  moduleRegistered: boolean;
  moduleEnabled: boolean;
  /** Permission ids declared by `request.moduleId`. No other vocabulary. */
  declaredPermissions: readonly string[];
  /** Active account and a membership in `activeHouseholdId`. */
  isActiveMember: boolean;
}

/**
 * Phase 1 decision. Phase 2 grant/deny replaces the class bound to
 * `AUTHORIZATION_POLICY`. Call sites stay on `AuthorizationService`.
 */
export interface AuthorizationPolicy {
  decide(facts: OpenHouseholdFacts): Promise<AuthorizationDecision>;
}

export const AUTHORIZATION_POLICY = Symbol('AUTHORIZATION_POLICY');

/**
 * Phase 1 household policy.
 * Order is fixed so a later phase can wrap this class and add checks
 * without reordering the existing denials.
 *
 * 1. Missing user id denies.
 * 2. A household id that is not the session's active household denies.
 * 3. An unknown or disabled module denies.
 * 4. A caller who is not an active member of that household denies.
 * 5. A shopping item the visibility hook rejects denies.
 * 6. A permission that module does not declare denies.
 * 7. Otherwise the declared permission is allowed.
 */
@Injectable()
export class OpenHouseholdPolicy implements AuthorizationPolicy {
  constructor(
    @Inject(SHOPPING_VISIBILITY)
    private readonly shopping: ShoppingItemVisibility,
  ) {}

  async decide(facts: OpenHouseholdFacts): Promise<AuthorizationDecision> {
    const moduleId = facts.request.moduleId;
    const permission = facts.request.permission;
    const userId = facts.request.userId.trim();
    if (userId === '') {
      return denyAuthorization({
        reason: 'unauthenticated',
        message: 'Authentication is required.',
        moduleId,
        permission,
      });
    }

    if (this.householdMismatch(facts)) {
      return denyAuthorization({
        reason: 'household-mismatch',
        message: 'The household does not match the active household.',
        moduleId,
        permission,
      });
    }

    if (!facts.moduleRegistered) {
      return denyAuthorization({
        reason: 'module-not-registered',
        message: `Module ${moduleId} is not registered.`,
        moduleId,
        permission,
      });
    }
    if (!facts.moduleEnabled) {
      return denyAuthorization({
        reason: 'module-disabled',
        message: `Module ${moduleId} is disabled.`,
        moduleId,
        permission,
      });
    }

    const householdId = facts.activeHouseholdId;
    if (
      householdId === null ||
      householdId.trim() === '' ||
      !facts.isActiveMember
    ) {
      return denyAuthorization({
        reason: 'not-household-member',
        message: 'An active household membership is required.',
        moduleId,
        permission,
      });
    }

    const resource = facts.request.resource;
    if (resource?.type === SHOPPING_ITEM_RESOURCE) {
      if (resource.id.trim() === '') {
        return denyAuthorization({
          reason: 'shopping-item-hidden',
          message: 'Shopping item was not found.',
          moduleId,
          permission,
        });
      }
      const visible = await this.shopping.canSee({
        userId,
        householdId,
        itemId: resource.id,
      });
      if (!visible) {
        return denyAuthorization({
          reason: 'shopping-item-hidden',
          message: 'Shopping item was not found.',
          moduleId,
          permission,
        });
      }
    }

    if (!facts.declaredPermissions.includes(permission)) {
      return denyAuthorization({
        reason: 'permission-not-declared',
        message: `Permission ${permission} is not declared by module ${moduleId}.`,
        moduleId,
        permission,
      });
    }

    const allowed: AuthorizationRequest = {
      userId,
      householdId,
      moduleId,
      permission,
    };
    if (resource !== undefined) {
      allowed.resource = resource;
    }
    return { allowed: true, request: allowed };
  }

  /**
   * The session household is the only household a check may name.
   * A client claim, or a request household id, that differs is rejected.
   * Comparison ignores UUID case and surrounding space.
   */
  private householdMismatch(facts: OpenHouseholdFacts): boolean {
    if (!sameHousehold(facts.request.householdId, facts.activeHouseholdId)) {
      return true;
    }
    if (
      facts.clientHouseholdId !== undefined &&
      !sameHousehold(facts.clientHouseholdId, facts.activeHouseholdId)
    ) {
      return true;
    }
    return false;
  }
}

function sameHousehold(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  return householdKey(left) === householdKey(right);
}

function householdKey(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  return value.trim().toLowerCase();
}
