import type { AuthorizationRequest } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import type { AuthorizationDecision } from './authorization-decision.js';
import {
  OpenHouseholdPolicy,
  type OpenHouseholdFacts,
} from './open-household-policy.js';
import {
  ClosedShoppingVisibility,
  SHOPPING_ITEM_RESOURCE,
  type ShoppingItemVisibility,
  type ShoppingItemVisibilityQuery,
} from './shopping-visibility.js';

const USER = 'user-1';
const HOUSEHOLD = 'household-1';
const OTHER = 'household-2';

describe('OpenHouseholdPolicy', () => {
  it('denies a missing user id before any other check', async () => {
    const shopping = trackingHook(true);
    const policy = new OpenHouseholdPolicy(shopping);
    const decision = await policy.decide(
      facts({
        request: request({ userId: '   ', householdId: OTHER }),
        clientHouseholdId: OTHER,
        moduleRegistered: false,
        moduleEnabled: false,
        isActiveMember: false,
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'unauthenticated',
      message: 'Authentication is required.',
    });
    expect(shopping.calls).toEqual([]);
  });

  it('denies a blank user id', async () => {
    const decision = await decide(facts({ request: request({ userId: '' }) }));
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'unauthenticated',
    });
  });

  it('denies a request aimed at another household', async () => {
    const shopping = trackingHook(true);
    const decision = await new OpenHouseholdPolicy(shopping).decide(
      facts({
        request: request({ householdId: OTHER }),
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'household-mismatch',
      message: 'The household does not match the active household.',
    });
    expect(shopping.calls).toEqual([]);
  });

  it('denies a client household id that differs from the session', async () => {
    const decision = await decide(
      facts({
        clientHouseholdId: OTHER,
      }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'household-mismatch',
    });
  });

  it('denies a client household id when the session has no household', async () => {
    const decision = await decide(
      facts({
        request: request({ householdId: null }),
        activeHouseholdId: null,
        isActiveMember: false,
        clientHouseholdId: OTHER,
      }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'household-mismatch',
    });
  });

  it('treats a differently cased household id as the same session household', async () => {
    const decision = await decide(
      facts({
        activeHouseholdId: HOUSEHOLD.toUpperCase(),
        request: request({ householdId: HOUSEHOLD }),
        clientHouseholdId: `  ${HOUSEHOLD.toUpperCase()}  `,
      }),
    );
    expect(decision.allowed).toBe(true);
    if (decision.allowed) {
      expect(decision.request.householdId).toBe(HOUSEHOLD.toUpperCase());
    }
  });

  it('denies a module that is not registered', async () => {
    const decision = await decide(
      facts({ moduleRegistered: false, moduleEnabled: false }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'module-not-registered',
      message: 'Module recipes is not registered.',
    });
  });

  it('denies a disabled module before membership or shopping visibility', async () => {
    const shopping = trackingHook(false);
    const decision = await new OpenHouseholdPolicy(shopping).decide(
      facts({
        moduleEnabled: false,
        isActiveMember: false,
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'module-disabled',
      message: 'Module recipes is disabled.',
    });
    expect(shopping.calls).toEqual([]);
  });

  it('denies a caller who is not an active member of the session household', async () => {
    const shopping = trackingHook(true);
    const decision = await new OpenHouseholdPolicy(shopping).decide(
      facts({
        isActiveMember: false,
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'not-household-member',
      message: 'An active household membership is required.',
    });
    expect(shopping.calls).toEqual([]);
  });

  it('denies a signed-in caller with no active household', async () => {
    const decision = await decide(
      facts({
        request: request({ householdId: null }),
        activeHouseholdId: null,
        isActiveMember: false,
      }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'not-household-member',
    });
  });

  it('denies a shopping item the visibility hook rejects', async () => {
    const shopping = trackingHook(false);
    const decision = await new OpenHouseholdPolicy(shopping).decide(
      facts({
        request: request({
          moduleId: 'shopping',
          permission: 'shopping:read',
        }),
        declaredPermissions: ['shopping:read', 'shopping:write'],
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-9' },
        clientHouseholdId: HOUSEHOLD,
      }),
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'shopping-item-hidden',
      message: 'Shopping item was not found.',
    });
    expect(shopping.calls).toEqual([
      { userId: USER, householdId: HOUSEHOLD, itemId: 'item-9' },
    ]);
  });

  it('denies a shopping item id that is blank without calling the hook', async () => {
    const shopping = trackingHook(true);
    const decision = await new OpenHouseholdPolicy(shopping).decide(
      facts({
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: '  ' },
      }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'shopping-item-hidden',
    });
    expect(shopping.calls).toEqual([]);
  });

  it('uses the closed shopping hook until the shopping module replaces it', async () => {
    const decision = await new OpenHouseholdPolicy(
      new ClosedShoppingVisibility(),
    ).decide(
      facts({
        request: request({
          moduleId: 'shopping',
          permission: 'shopping:read',
        }),
        declaredPermissions: ['shopping:read'],
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'shopping-item-hidden',
    });
  });

  it('allows a declared permission when the shopping item is visible', async () => {
    const shopping = trackingHook(true);
    const decision = await new OpenHouseholdPolicy(shopping).decide(
      facts({
        request: request({
          moduleId: 'shopping',
          permission: 'shopping:write',
        }),
        declaredPermissions: ['shopping:read', 'shopping:write'],
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );

    expect(decision).toEqual({
      allowed: true,
      request: {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'shopping',
        permission: 'shopping:write',
        resource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      },
    });
  });

  it('does not consult shopping visibility for another resource type', async () => {
    const shopping = trackingHook(false);
    const decision = await new OpenHouseholdPolicy(shopping).decide(
      facts({
        requestResource: { type: 'file-asset', id: 'asset-1' },
      }),
    );
    expect(decision.allowed).toBe(true);
    expect(shopping.calls).toEqual([]);
  });

  it('allows a permission the enabled module declares', async () => {
    const decision = await decide(facts());
    expect(decision).toEqual({
      allowed: true,
      request: {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'recipes',
        permission: 'recipes:read',
      },
    });
  });

  it('denies a permission that module does not declare', async () => {
    const decision = await decide(
      facts({
        request: request({ permission: 'recipes:admin' }),
      }),
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'permission-not-declared',
      message: 'Permission recipes:admin is not declared by module recipes.',
    });
  });

  it('checks shopping visibility before an undeclared permission', async () => {
    const hidden = trackingHook(false);
    const hiddenDecision = await new OpenHouseholdPolicy(hidden).decide(
      facts({
        request: request({ permission: 'recipes:admin' }),
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );
    expect(hiddenDecision).toMatchObject({
      allowed: false,
      reason: 'shopping-item-hidden',
    });

    const visible = trackingHook(true);
    const visibleDecision = await new OpenHouseholdPolicy(visible).decide(
      facts({
        request: request({ permission: 'recipes:admin' }),
        requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
    );
    expect(visibleDecision).toMatchObject({
      allowed: false,
      reason: 'permission-not-declared',
    });
  });

  it('propagates a shopping visibility failure', async () => {
    const policy = new OpenHouseholdPolicy({
      canSee(): Promise<boolean> {
        return Promise.reject(new Error('shopping visibility failed'));
      },
    });
    await expect(
      policy.decide(
        facts({
          requestResource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
        }),
      ),
    ).rejects.toThrow('shopping visibility failed');
  });
});

function decide(input: OpenHouseholdFacts): Promise<AuthorizationDecision> {
  return new OpenHouseholdPolicy(trackingHook(true)).decide(input);
}

function facts(
  overrides: Partial<OpenHouseholdFacts> & {
    requestResource?: AuthorizationRequest['resource'];
  } = {},
): OpenHouseholdFacts {
  const { requestResource, request: requestOverride, ...rest } = overrides;
  const base = request();
  const nextRequest = requestOverride ?? base;
  if (requestResource !== undefined) {
    nextRequest.resource = requestResource;
  }
  return {
    request: nextRequest,
    activeHouseholdId: HOUSEHOLD,
    moduleRegistered: true,
    moduleEnabled: true,
    declaredPermissions: ['recipes:read', 'recipes:write'],
    isActiveMember: true,
    ...rest,
  };
}

function request(
  overrides: Partial<AuthorizationRequest> = {},
): AuthorizationRequest {
  return {
    userId: USER,
    householdId: HOUSEHOLD,
    moduleId: 'recipes',
    permission: 'recipes:read',
    ...overrides,
  };
}

function trackingHook(visible: boolean): ShoppingItemVisibility & {
  calls: ShoppingItemVisibilityQuery[];
} {
  const calls: ShoppingItemVisibilityQuery[] = [];
  return {
    calls,
    canSee(query: ShoppingItemVisibilityQuery): Promise<boolean> {
      calls.push(query);
      return Promise.resolve(visible);
    },
  };
}
