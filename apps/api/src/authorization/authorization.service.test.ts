import {
  ForbiddenException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ModuleRegistryUnavailableError } from '../registry/module-errors.js';
import {
  AuthorizationDeniedError,
  type AuthorizationDecision,
} from './authorization-decision.js';
import { AuthorizationService } from './authorization.service.js';
import { readClientHouseholdId } from './client-household.js';
import type { HouseholdAccess } from './household-access.js';
import type { ModuleAccess } from './module-access.js';
import { OpenHouseholdPolicy } from './open-household-policy.js';
import {
  FILE_ASSET_RESOURCE,
  SHOPPING_ITEM_RESOURCE,
  type ShoppingItemVisibility,
  type ShoppingItemVisibilityQuery,
} from './shopping-visibility.js';

const USER = 'user-1';
const ROOMMATE = 'user-2';
const HOUSEHOLD = 'household-1';
const OTHER = 'household-2';

describe('AuthorizationService', () => {
  it('denies a missing session before reading modules or membership', async () => {
    let described = 0;
    let memberships = 0;
    const { service } = harness({
      modules: {
        describe() {
          described += 1;
          return Promise.resolve({
            registered: true,
            enabled: true,
            permissions: ['recipes:read'],
          });
        },
      },
      members: {
        async isActiveMember() {
          memberships += 1;
          return true;
        },
      },
    });

    const decision = await service.authorize(
      {
        userId: ' ',
        householdId: OTHER,
        moduleId: 'recipes',
        permission: 'recipes:read',
      },
      { activeHouseholdId: HOUSEHOLD, clientHouseholdId: OTHER },
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'unauthenticated',
    });
    expect(described).toBe(0);
    expect(memberships).toBe(0);
  });

  it('checks membership of the session household and rejects a client household id', async () => {
    const seen: string[] = [];
    const { service } = harness({
      members: {
        async isActiveMember(userId, householdId) {
          seen.push(`${userId}:${householdId}`);
          return true;
        },
      },
    });

    const decision = await service.authorize(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'recipes',
        permission: 'recipes:read',
      },
      { activeHouseholdId: HOUSEHOLD, clientHouseholdId: OTHER },
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'household-mismatch',
    });
    expect(seen).toEqual([`${USER}:${HOUSEHOLD}`]);
  });

  it('does not query a client household when the session has none', async () => {
    const seen: string[] = [];
    const { service } = harness({
      members: {
        async isActiveMember(userId, householdId) {
          seen.push(`${userId}:${householdId}`);
          return true;
        },
      },
    });

    const decision = await service.authorize(
      {
        userId: USER,
        householdId: null,
        moduleId: 'recipes',
        permission: 'recipes:read',
      },
      { activeHouseholdId: null, clientHouseholdId: OTHER },
    );

    expect(decision).toMatchObject({
      allowed: false,
      reason: 'household-mismatch',
    });
    expect(seen).toEqual([]);
  });

  it('allows a declared permission and keeps the session household on the request', async () => {
    const { service } = harness();
    const decision = await service.authorize(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'recipes',
        permission: 'recipes:read',
      },
      { activeHouseholdId: HOUSEHOLD, clientHouseholdId: HOUSEHOLD },
    );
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

  it('throws AuthorizationDeniedError from assertAuthorized', async () => {
    const { service } = harness();
    await expect(
      service.assertAuthorized(
        {
          userId: '',
          householdId: null,
          moduleId: 'recipes',
          permission: 'recipes:read',
        },
        { activeHouseholdId: null },
      ),
    ).rejects.toBeInstanceOf(AuthorizationDeniedError);
  });

  it('serves commands, widgets, search, subscribers, and jobs through one policy', async () => {
    const { service, shopping } = harness();
    const principal = { userId: USER, activeHouseholdId: HOUSEHOLD };
    const check = { moduleId: 'recipes', permission: 'recipes:read' };
    const decisions = await Promise.all([
      service.authorizeCommand(principal, check),
      service.authorizeWidget(principal, check),
      service.authorizeSearch(principal, check),
      service.authorizeSubscriber(principal, check),
      service.authorizeJob(principal, check),
    ]);
    expect(decisions.every((decision) => decision.allowed)).toBe(true);

    const hidden = await service.authorizeWidget(principal, {
      moduleId: 'shopping',
      permission: 'shopping:read',
      resource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
    });
    expect(hidden).toMatchObject({
      allowed: false,
      reason: 'shopping-item-hidden',
    });
    expect(shopping.calls).toEqual([
      { userId: USER, householdId: HOUSEHOLD, itemId: 'item-1' },
    ]);
  });

  it('records the asset id on a file download and does not treat it as a shopping item', async () => {
    const { service, shopping } = harness();
    const decision = await service.authorizeFileDownload(
      { userId: USER, activeHouseholdId: HOUSEHOLD },
      {
        moduleId: 'recipes',
        permission: 'recipes:read',
        assetId: 'asset-1',
      },
    );
    expect(decision).toMatchObject({
      allowed: true,
      request: {
        resource: { type: FILE_ASSET_RESOURCE, id: 'asset-1' },
      },
    });
    expect(shopping.calls).toEqual([]);
  });

  it('maps handler denials onto the existing status codes', async () => {
    const { service } = harness();
    await expectHttp(
      service.authorizeHandler(
        {},
        { moduleId: 'recipes', permission: 'recipes:read' },
      ),
      UnauthorizedException,
      401,
      'Authentication is required.',
    );

    await expectHttp(
      service.authorizeHandler(memberRequest(), {
        moduleId: 'recipes',
        permission: 'recipes:read',
        clientHouseholdId: OTHER,
      }),
      ForbiddenException,
      403,
      'The household does not match the active household.',
    );

    await expectHttp(
      service.authorizeHandler(memberRequest(), {
        moduleId: 'recipes',
        permission: 'recipes:admin',
      }),
      ForbiddenException,
      403,
      'Permission recipes:admin is not declared by module recipes.',
    );

    await expectHttp(
      service.authorizeHandler(memberRequest(), {
        moduleId: 'shopping',
        permission: 'shopping:read',
        resource: { type: SHOPPING_ITEM_RESOURCE, id: 'item-1' },
      }),
      404,
      'Shopping item was not found.',
    );

    await expect(
      service.authorizeHandler(memberRequest(), {
        moduleId: 'recipes',
        permission: 'recipes:read',
      }),
    ).resolves.toMatchObject({ allowed: true });
  });

  it('maps a disabled module on the handler to 404', async () => {
    const { service } = harness({
      modules: catalog({ recipesEnabled: false }),
    });
    await expectHttp(
      service.authorizeHandler(memberRequest(), {
        moduleId: 'recipes',
        permission: 'recipes:read',
      }),
      404,
      'Module recipes is disabled.',
    );
  });

  it('maps a registry outage to 503', async () => {
    const { service } = harness({
      modules: {
        describe() {
          return Promise.reject(
            new ModuleRegistryUnavailableError(new Error('database down')),
          );
        },
      },
    });
    await expectHttp(
      service.authorizeHandler(memberRequest(), {
        moduleId: 'recipes',
        permission: 'recipes:read',
      }),
      ServiceUnavailableException,
      503,
      /Module registry could not read enabled state/,
    );
  });

  it('does not treat core as a registered product module', async () => {
    const { service } = harness();
    const decision = await service.authorize(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'core',
        permission: 'core:write',
      },
      { activeHouseholdId: HOUSEHOLD },
    );
    expect(decision).toMatchObject({
      allowed: false,
      reason: 'module-not-registered',
    });
  });

  it('allows a core setting permission without granting a product permission', async () => {
    const { service, shopping } = harness();
    const allowed = await service.authorizeCoreSetting(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'core',
        permission: 'core:write',
      },
      { activeHouseholdId: HOUSEHOLD },
      ['core:write'],
    );
    expect(allowed).toMatchObject({ allowed: true });
    expect(shopping.calls).toEqual([]);

    const product = await service.authorizeCoreSetting(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'shopping',
        permission: 'shopping:write',
      },
      { activeHouseholdId: HOUSEHOLD },
      ['core:write', 'shopping:write'],
    );
    expect(product).toMatchObject({
      allowed: false,
      reason: 'module-not-registered',
    });

    const undeclared = await service.authorizeCoreSetting(
      {
        userId: USER,
        householdId: HOUSEHOLD,
        moduleId: 'core',
        permission: 'shopping:write',
      },
      { activeHouseholdId: HOUSEHOLD, clientHouseholdId: OTHER },
      ['core:write'],
    );
    expect(undeclared).toMatchObject({
      allowed: false,
      reason: 'household-mismatch',
    });
  });
});

describe('readClientHouseholdId', () => {
  it('ignores a missing household id and rejects a value that is not a string', () => {
    expect(readClientHouseholdId(undefined)).toEqual({ supplied: false });
    expect(readClientHouseholdId({})).toEqual({ supplied: false });
    expect(readClientHouseholdId({ householdId: null })).toEqual({
      supplied: false,
    });
    expect(readClientHouseholdId({ name: 'Kitchen' })).toEqual({
      supplied: false,
    });
    expect(readClientHouseholdId({ householdId: HOUSEHOLD })).toEqual({
      supplied: true,
      householdId: HOUSEHOLD,
    });
    expect(readClientHouseholdId({ householdId: 12 })).toEqual({
      supplied: true,
      householdId: '',
    });
    expect(readClientHouseholdId({ householdId: [HOUSEHOLD] })).toEqual({
      supplied: true,
      householdId: '',
    });
  });

  it('allows a household file and denies another household or a personal file', async () => {
    let memberships = 0;
    const { service } = harness({
      members: {
        async isActiveMember(userId, householdId) {
          memberships += 1;
          return (
            householdId === HOUSEHOLD &&
            (userId === USER || userId === ROOMMATE)
          );
        },
      },
    });
    const shared = {
      assetId: 'asset-1',
      householdId: HOUSEHOLD,
      userId: null,
    };
    const personal = {
      assetId: 'asset-2',
      householdId: HOUSEHOLD,
      userId: USER,
    };

    await expect(
      service.authorizeFileAccess(
        { userId: ROOMMATE, activeHouseholdId: HOUSEHOLD },
        { permission: 'files:read', asset: shared },
      ),
    ).resolves.toMatchObject({ allowed: true });

    await expect(
      service.authorizeFileAccess(
        { userId: USER, activeHouseholdId: HOUSEHOLD },
        { permission: 'files:read', asset: personal },
      ),
    ).resolves.toMatchObject({
      allowed: true,
      request: { resource: { type: FILE_ASSET_RESOURCE, id: 'asset-2' } },
    });

    const otherHousehold = await service.authorizeFileAccess(
      { userId: USER, activeHouseholdId: HOUSEHOLD },
      {
        permission: 'files:write',
        asset: { ...shared, householdId: OTHER },
      },
    );
    expect(otherHousehold).toMatchObject({
      allowed: false,
      reason: 'file-asset-hidden',
      message: 'File was not found.',
    });

    const otherUser = await service.authorizeFileAccess(
      { userId: ROOMMATE, activeHouseholdId: HOUSEHOLD },
      { permission: 'files:write', asset: personal },
    );
    expect(otherUser).toMatchObject({
      allowed: false,
      reason: 'file-asset-hidden',
    });

    const mismatch = await service.authorizeFileAccess(
      { userId: USER, activeHouseholdId: HOUSEHOLD },
      {
        permission: 'files:read',
        asset: shared,
        clientHouseholdId: OTHER,
      },
    );
    expect(mismatch).toMatchObject({
      allowed: false,
      reason: 'household-mismatch',
    });

    const missing = await service.authorizeFileAccess(
      { userId: null, activeHouseholdId: null },
      { permission: 'files:read', asset: shared },
    );
    expect(missing).toMatchObject({
      allowed: false,
      reason: 'unauthenticated',
    });
    expect(memberships).toBe(5);
  });

  it('allows a household member to run a reference import check', async () => {
    const { service } = harness();
    await expect(
      service.authorizeReferenceImport({
        userId: USER,
        activeHouseholdId: HOUSEHOLD,
      }),
    ).resolves.toMatchObject({
      allowed: true,
      request: {
        moduleId: 'core',
        permission: 'nutrition:import',
        householdId: HOUSEHOLD,
      },
    });
  });

  it('denies a reference import without an active household membership', async () => {
    const { service } = harness();
    await expect(
      service.authorizeReferenceImport({
        userId: USER,
        activeHouseholdId: null,
      }),
    ).resolves.toMatchObject({
      allowed: false,
      reason: 'not-household-member',
      permission: 'nutrition:import',
    });
  });
});

function memberRequest(): { user: unknown } {
  return {
    user: {
      id: USER,
      email: null,
      username: 'ada',
      displayName: 'Ada',
      role: 'MEMBER',
      active: true,
      sessionId: 'session-1',
      activeHousehold: { id: HOUSEHOLD, name: 'Kitchen' },
      householdRole: 'MEMBER',
      memberships: [],
    },
  };
}

function harness(options?: {
  members?: HouseholdAccess;
  modules?: ModuleAccess;
  shoppingVisible?: boolean;
}): {
  service: AuthorizationService;
  shopping: ShoppingItemVisibility & { calls: ShoppingItemVisibilityQuery[] };
} {
  const shopping = trackingHook(options?.shoppingVisible ?? false);
  const service = new AuthorizationService(
    options?.modules ?? catalog(),
    options?.members ?? allowMember(),
    new OpenHouseholdPolicy(shopping),
  );
  return { service, shopping };
}

function allowMember(): HouseholdAccess {
  return {
    async isActiveMember(userId, householdId) {
      return userId === USER && householdId === HOUSEHOLD;
    },
  };
}

function catalog(options?: { recipesEnabled?: boolean }): ModuleAccess {
  const recipesEnabled = options?.recipesEnabled ?? true;
  return {
    async describe(moduleId: string) {
      if (moduleId === 'recipes') {
        return {
          registered: true,
          enabled: recipesEnabled,
          permissions: ['recipes:read', 'recipes:write'],
        };
      }
      if (moduleId === 'shopping') {
        return {
          registered: true,
          enabled: true,
          permissions: ['shopping:read', 'shopping:write'],
        };
      }
      return { registered: false, enabled: false, permissions: [] };
    },
  };
}

function trackingHook(visible: boolean): ShoppingItemVisibility & {
  calls: ShoppingItemVisibilityQuery[];
} {
  const calls: ShoppingItemVisibilityQuery[] = [];
  return {
    calls,
    canSee(query) {
      calls.push(query);
      return Promise.resolve(visible);
    },
  };
}

async function expectHttp(
  promise: Promise<AuthorizationDecision | void>,
  statusOrType: number | (new (...args: never[]) => HttpException),
  statusOrMessage: number | string | RegExp,
  message?: string | RegExp,
): Promise<void> {
  const expectedStatus =
    typeof statusOrType === 'number' ? statusOrType : statusOrMessage;
  const expectedMessage =
    typeof statusOrType === 'number' ? statusOrMessage : message;
  const expectedType =
    typeof statusOrType === 'number' ? HttpException : statusOrType;
  try {
    await promise;
    throw new Error(`expected HTTP ${String(expectedStatus)}`);
  } catch (error: unknown) {
    if (!(error instanceof HttpException)) {
      throw error;
    }
    expect(error).toBeInstanceOf(expectedType);
    expect(error.getStatus()).toBe(expectedStatus);
    if (expectedMessage instanceof RegExp) {
      expect(error.message).toMatch(expectedMessage);
    } else if (typeof expectedMessage === 'string') {
      expect(error.message).toBe(expectedMessage);
    }
  }
}
