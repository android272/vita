import type { AuthorizationRequest, RecordOwnership } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import { CoreV2AuthorizationPolicy } from './core-v2-policy.js';
import { MemoryAuthorizationGrantStore } from './memory-grant-store.js';
import {
  OpenHouseholdPolicy,
  type OpenHouseholdFacts,
} from './open-household-policy.js';
import { authorizationHttpException } from './authorization-decision.js';

const OWNER = 'owner-1';
const MEMBER = 'member-1';
const HOUSEHOLD = 'household-1';

describe('CoreV2AuthorizationPolicy', () => {
  it('keeps the household collaborative default when ownership is omitted', async () => {
    const { policy } = harness();
    const decision = await policy.decide(facts());
    expect(decision).toMatchObject({ allowed: true });
  });

  it('denies a personal record to a household member without a share or manager grant', async () => {
    const { policy } = harness();
    const decision = await policy.decide(
      facts({
        request: request({
          userId: MEMBER,
          ownership: personal(OWNER),
          resource: { type: 'food-log-entry', id: 'entry-1' },
        }),
      }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'record-hidden',
      message: 'Record was not found.',
    });
    const denial = decision.allowed ? undefined : decision;
    expect(denial).toBeDefined();
    if (denial !== undefined) {
      expect(authorizationHttpException(denial).getStatus()).toBe(404);
    }
  });

  it('allows the personal owner', async () => {
    const { policy } = harness();
    const decision = await policy.decide(
      facts({
        request: request({
          userId: OWNER,
          ownership: personal(OWNER),
        }),
      }),
    );
    expect(decision.allowed).toBe(true);
  });

  it('allows an explicit share and honors a later revoke on the next check', async () => {
    const store = new MemoryAuthorizationGrantStore();
    const { policy } = harness(store);
    store.grants.push({
      id: 'grant-1',
      grantorUserId: OWNER,
      granteeUserId: MEMBER,
      ownerUserId: OWNER,
      ownershipScope: 'PERSONAL',
      moduleId: 'food-log',
      resourceType: null,
      resourceId: null,
      profileId: 'view-only',
      permissions: ['food_log:read'],
      effect: 'ALLOW',
      canDelegate: false,
    });
    const allowed = await policy.decide(
      facts({
        request: request({
          userId: MEMBER,
          permission: 'food_log:read',
          ownership: personal(OWNER),
        }),
      }),
    );
    expect(allowed.allowed).toBe(true);

    store.grants = [];
    const revoked = await policy.decide(
      facts({
        request: request({
          userId: MEMBER,
          permission: 'food_log:read',
          ownership: personal(OWNER),
        }),
      }),
    );
    expect(revoked).toMatchObject({ allowed: false, reason: 'record-hidden' });
    expect(store.loads).toBe(2);
  });

  it('lets an explicit deny win over an allow', async () => {
    const store = new MemoryAuthorizationGrantStore();
    const { policy } = harness(store);
    store.grants.push(
      {
        id: 'allow-1',
        grantorUserId: OWNER,
        granteeUserId: MEMBER,
        ownerUserId: OWNER,
        ownershipScope: 'PERSONAL',
        moduleId: 'food-log',
        resourceType: null,
        resourceId: null,
        profileId: 'collaborate',
        permissions: ['food_log:read', 'food_log:write'],
        effect: 'ALLOW',
        canDelegate: false,
      },
      {
        id: 'deny-1',
        grantorUserId: OWNER,
        granteeUserId: MEMBER,
        ownerUserId: OWNER,
        ownershipScope: 'PERSONAL',
        moduleId: 'food-log',
        resourceType: null,
        resourceId: null,
        profileId: 'none',
        permissions: ['food_log:read'],
        effect: 'DENY',
        canDelegate: false,
      },
    );
    const decision = await policy.decide(
      facts({
        request: request({
          userId: MEMBER,
          permission: 'food_log:read',
          ownership: personal(OWNER),
        }),
      }),
    );
    expect(decision).toMatchObject({ allowed: false, reason: 'record-hidden' });
  });

  it('narrows a view-only share so write stays denied', async () => {
    const store = new MemoryAuthorizationGrantStore();
    const { policy } = harness(store);
    store.grants.push({
      id: 'grant-1',
      grantorUserId: OWNER,
      granteeUserId: MEMBER,
      ownerUserId: OWNER,
      ownershipScope: 'PERSONAL',
      moduleId: 'food-log',
      resourceType: null,
      resourceId: null,
      profileId: 'view-only',
      permissions: ['food_log:read'],
      effect: 'ALLOW',
      canDelegate: false,
    });
    const write = await policy.decide(
      facts({
        request: request({
          userId: MEMBER,
          permission: 'food_log:write',
          ownership: personal(OWNER),
        }),
      }),
    );
    expect(write).toMatchObject({ allowed: false, reason: 'record-hidden' });
  });

  it('does not let household ADMIN override a private household record', async () => {
    const { policy } = harness();
    const decision = await policy.decide(
      facts({
        request: request({
          userId: MEMBER,
          moduleId: 'recipes',
          permission: 'recipes:read',
          resource: { type: 'recipe', id: 'recipe-1' },
          ownership: {
            scope: 'HOUSEHOLD',
            householdId: HOUSEHOLD,
            visibility: 'PRIVATE',
            privacyControllerUserId: OWNER,
          },
        }),
      }),
    );
    expect(decision).toMatchObject({ allowed: false, reason: 'record-hidden' });
  });

  it('allows the privacy controller of a private household record', async () => {
    const { policy } = harness();
    const decision = await policy.decide(
      facts({
        request: request({
          userId: OWNER,
          moduleId: 'recipes',
          permission: 'recipes:read',
          resource: { type: 'recipe', id: 'recipe-1' },
          ownership: {
            scope: 'HOUSEHOLD',
            householdId: HOUSEHOLD,
            visibility: 'PRIVATE',
            privacyControllerUserId: OWNER,
          },
        }),
      }),
    );
    expect(decision.allowed).toBe(true);
  });

  it('allows a manager with an explicit module grant', async () => {
    const store = new MemoryAuthorizationGrantStore();
    const { policy } = harness(store);
    store.management.push({
      relationshipId: 'rel-1',
      managerUserId: MEMBER,
      subjectUserId: OWNER,
      status: 'ACTIVE',
      canDelegate: false,
      moduleId: 'food-log',
      profileId: 'view-only',
      permissions: ['food_log:read'],
      moduleCanDelegate: false,
    });
    const decision = await policy.decide(
      facts({
        request: request({
          userId: MEMBER,
          permission: 'food_log:read',
          ownership: personal(OWNER),
        }),
      }),
    );
    expect(decision.allowed).toBe(true);
  });
});

function harness(store = new MemoryAuthorizationGrantStore()) {
  const household = new OpenHouseholdPolicy({
    canSee() {
      return Promise.resolve(true);
    },
  });
  return {
    policy: new CoreV2AuthorizationPolicy(household, store),
    store,
  };
}

function personal(ownerUserId: string): RecordOwnership {
  return { scope: 'PERSONAL', ownerUserId };
}

function request(
  overrides: Partial<AuthorizationRequest> = {},
): AuthorizationRequest {
  return {
    userId: MEMBER,
    householdId: HOUSEHOLD,
    moduleId: 'food-log',
    permission: 'food_log:read',
    ...overrides,
  };
}

function facts(
  overrides: Partial<OpenHouseholdFacts> & {
    request?: AuthorizationRequest;
  } = {},
): OpenHouseholdFacts {
  return {
    request: overrides.request ?? request(),
    activeHouseholdId: HOUSEHOLD,
    moduleRegistered: true,
    moduleEnabled: true,
    declaredPermissions: [
      'food_log:read',
      'food_log:write',
      'recipes:read',
      'recipes:write',
    ],
    isActiveMember: true,
    ...overrides,
  };
}
