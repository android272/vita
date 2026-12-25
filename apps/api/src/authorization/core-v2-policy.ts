import { Inject, Injectable } from '@nestjs/common';
import type { RecordOwnership } from '@vita/contracts';
import {
  denyAuthorization,
  type AuthorizationDecision,
} from './authorization-decision.js';
import {
  AUTHORIZATION_GRANT_STORE,
  type AuthorizationGrantStore,
  type LiveGrantFacts,
} from './grant-store.js';
import {
  OpenHouseholdPolicy,
  type AuthorizationPolicy,
  type OpenHouseholdFacts,
} from './open-household-policy.js';

export const RECORD_NOT_FOUND_MESSAGE = 'Record was not found.';

/**
 * Core v2 policy. Phase 1 module checks still run first, so Recipes,
 * Pantry, Meal Planning, and Shopping Lists keep the collaborative
 * household default until a call site passes record ownership.
 * Grants are loaded from the database on every check.
 */
@Injectable()
export class CoreV2AuthorizationPolicy implements AuthorizationPolicy {
  constructor(
    private readonly household: OpenHouseholdPolicy,
    @Inject(AUTHORIZATION_GRANT_STORE)
    private readonly grants: AuthorizationGrantStore,
  ) {}

  async decide(facts: OpenHouseholdFacts): Promise<AuthorizationDecision> {
    const baseline = await this.household.decide(facts);
    if (!baseline.allowed) {
      return baseline;
    }
    const ownership = facts.request.ownership;
    if (ownership === undefined) {
      return baseline;
    }
    return this.decideOwned(facts, ownership, baseline.request.userId);
  }

  private async decideOwned(
    facts: OpenHouseholdFacts,
    ownership: RecordOwnership,
    userId: string,
  ): Promise<AuthorizationDecision> {
    const moduleId = facts.request.moduleId;
    const permission = facts.request.permission;
    if (ownership.scope !== 'PERSONAL' && ownership.scope !== 'HOUSEHOLD') {
      return hidden(moduleId, permission);
    }

    const live = await this.grants.load({
      actorUserId: userId,
      moduleId,
      permission,
      ownership,
      ...(facts.request.resource === undefined
        ? {}
        : {
            resourceType: facts.request.resource.type,
            resourceId: facts.request.resource.id,
          }),
    });

    if (explicitDeny(live, permission)) {
      return hidden(moduleId, permission);
    }

    if (ownership.scope === 'PERSONAL') {
      return this.decidePersonal(facts, ownership, userId, live);
    }
    return this.decideHousehold(facts, ownership, userId, live);
  }

  private decidePersonal(
    facts: OpenHouseholdFacts,
    ownership: RecordOwnership,
    userId: string,
    live: LiveGrantFacts,
  ): AuthorizationDecision {
    const moduleId = facts.request.moduleId;
    const permission = facts.request.permission;
    const ownerUserId = ownership.ownerUserId?.trim() ?? '';
    if (ownerUserId === '') {
      return hidden(moduleId, permission);
    }
    if (userId === ownerUserId) {
      return allow(facts, userId);
    }
    if (
      allowedByGrant(live, permission) ||
      allowedByManagement(live, permission)
    ) {
      return allow(facts, userId);
    }
    return hidden(moduleId, permission);
  }

  private decideHousehold(
    facts: OpenHouseholdFacts,
    ownership: RecordOwnership,
    userId: string,
    live: LiveGrantFacts,
  ): AuthorizationDecision {
    const moduleId = facts.request.moduleId;
    const permission = facts.request.permission;
    const privacy = live.privacy;
    const visibility =
      privacy?.visibility ?? ownership.visibility ?? 'HOUSEHOLD';
    if (visibility === 'HOUSEHOLD') {
      return allow(facts, userId);
    }

    const controller =
      privacy?.privacyControllerUserId ??
      ownership.privacyControllerUserId ??
      '';
    if (controller !== '' && userId === controller) {
      return allow(facts, userId);
    }

    const selected =
      privacy?.selectedUserIds ?? ownership.selectedUserIds ?? [];
    if (visibility === 'SELECTED_USERS' && selected.includes(userId)) {
      return allow(facts, userId);
    }

    if (
      allowedByGrant(live, permission) ||
      allowedByManagement(live, permission)
    ) {
      return allow(facts, userId);
    }

    // Household ADMIN cannot override a private record.
    return hidden(moduleId, permission);
  }
}

function explicitDeny(live: LiveGrantFacts, permission: string): boolean {
  return live.grants.some(
    (grant) =>
      grant.effect === 'DENY' &&
      (grant.permissions.length === 0 ||
        grant.permissions.includes(permission)),
  );
}

function allowedByGrant(live: LiveGrantFacts, permission: string): boolean {
  return live.grants.some(
    (grant) =>
      grant.effect === 'ALLOW' && grant.permissions.includes(permission),
  );
}

function allowedByManagement(
  live: LiveGrantFacts,
  permission: string,
): boolean {
  return live.management.some((grant) =>
    grant.permissions.includes(permission),
  );
}

function allow(
  facts: OpenHouseholdFacts,
  userId: string,
): AuthorizationDecision {
  const householdId = facts.activeHouseholdId;
  if (householdId === null) {
    return hidden(facts.request.moduleId, facts.request.permission);
  }
  return {
    allowed: true,
    request: {
      userId,
      householdId,
      moduleId: facts.request.moduleId,
      permission: facts.request.permission,
      ...(facts.request.resource === undefined
        ? {}
        : { resource: facts.request.resource }),
      ...(facts.request.ownership === undefined
        ? {}
        : { ownership: facts.request.ownership }),
    },
  };
}

function hidden(moduleId: string, permission: string): AuthorizationDecision {
  return denyAuthorization({
    reason: 'record-hidden',
    message: RECORD_NOT_FOUND_MESSAGE,
    moduleId,
    permission,
  });
}
