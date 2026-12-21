import type { JsonObject } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import {
  denyAuthorization,
  type AuthorizationDecision,
} from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationCheck,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import {
  fixtureCommand,
  fixtureManifest,
} from '../platform/manifest-fixture.js';
import { CommandRegistry } from './command-registry.service.js';
import { CommandService } from './command-service.js';
import type { CommandRegistration } from './command-types.js';

const member: AuthorizationPrincipal = {
  userId: 'user-a',
  activeHouseholdId: 'home',
};

describe('CommandService', () => {
  it('does not run a fuzzy or exact match', async () => {
    const calls = { handle: 0 };
    const service = serviceFor(calls, allowAll);
    const matches = await service.match(member, 'recipes.add-ingredient');

    expect(matches.map((hit) => hit.id)).toEqual(['recipes.add-ingredient']);
    expect(calls.handle).toBe(0);
    expect(JSON.stringify(matches)).not.toContain('completed');
  });

  it('omits commands from a module disabled for the principal', async () => {
    const calls = { handle: 0 };
    const service = serviceFor(calls, (check) => {
      if (check.moduleId === 'pantry') {
        return denyAuthorization({
          reason: 'module-disabled',
          message: 'Module pantry is disabled.',
          moduleId: check.moduleId,
          permission: check.permission,
        });
      }
      return null;
    });

    const listed = await service.list(member);
    const matches = await service.match(member, 'pantry item');

    expect(listed.map((command) => command.moduleId)).toEqual(['recipes']);
    expect(matches).toEqual([]);
    expect(JSON.stringify({ listed, matches })).not.toContain(
      'Add pantry item',
    );
    expect(calls.handle).toBe(0);
  });

  it('denies an unauthorized caller before the handler runs', async () => {
    const calls = { handle: 0 };
    const service = serviceFor(calls, () =>
      denyAuthorization({
        reason: 'not-household-member',
        message: 'An active household membership is required.',
        moduleId: 'recipes',
        permission: 'recipes:write',
      }),
    );

    await expect(
      service.dispatch(member, 'recipes.add-ingredient', {
        input: { recipeId: 'recipe-1' },
        confirm: true,
        shell: {
          scope: 'selection',
          moduleId: 'recipes',
          route: null,
          selectionId: 'recipe-1',
        },
      }),
    ).rejects.toThrow(/active household membership/);
    expect(calls.handle).toBe(0);
  });

  it('rejects input outside the schema and does not run the handler', async () => {
    const calls = { handle: 0 };
    const service = serviceFor(calls, allowAll);

    await expect(
      service.dispatch(member, 'recipes.add-ingredient', {
        input: { recipeId: 'recipe-1', note: 'private' },
        confirm: false,
        shell: {
          scope: 'global',
          moduleId: null,
          route: null,
          selectionId: null,
        },
      }),
    ).rejects.toThrow(/outside the schema/);
    expect(calls.handle).toBe(0);
  });

  it('returns prompt, unavailable, and confirmation without running the handler', async () => {
    const calls = { handle: 0 };
    const service = serviceFor(calls, allowAll, {
      resolveContext: (shell) => {
        if (shell.scope === 'module' && shell.moduleId === 'pantry') {
          return {
            policy: 'unavailable',
            explanation: 'Pantry cannot change a recipe.',
          };
        }
        if (shell.selectionId === null) {
          return { policy: 'prompt' };
        }
        return { policy: 'resolve' };
      },
    });

    const missing = await service.dispatch(member, 'recipes.add-ingredient', {
      input: {},
      confirm: false,
      shell: {
        scope: 'global',
        moduleId: null,
        route: null,
        selectionId: null,
      },
    });
    expect(missing).toMatchObject({ status: 'prompt', missing: ['recipeId'] });

    const unavailable = await service.dispatch(
      member,
      'recipes.add-ingredient',
      {
        input: { recipeId: 'recipe-1' },
        confirm: true,
        shell: {
          scope: 'module',
          moduleId: 'pantry',
          route: null,
          selectionId: null,
        },
      },
    );
    expect(unavailable).toEqual({
      status: 'unavailable',
      explanation: 'Pantry cannot change a recipe.',
    });

    const confirm = await service.dispatch(member, 'recipes.add-ingredient', {
      input: { recipeId: 'recipe-1' },
      confirm: false,
      shell: {
        scope: 'selection',
        moduleId: 'recipes',
        route: null,
        selectionId: 'recipe-1',
      },
    });
    expect(confirm.status).toBe('confirmation-required');
    expect(calls.handle).toBe(0);

    const completed = await service.dispatch(member, 'recipes.add-ingredient', {
      input: { recipeId: 'recipe-1' },
      confirm: true,
      shell: {
        scope: 'selection',
        moduleId: 'recipes',
        route: null,
        selectionId: 'recipe-1',
      },
    });
    expect(completed).toEqual({ status: 'completed', output: { ok: true } });
    expect(calls.handle).toBe(1);
  });
});

function serviceFor(
  calls: { handle: number },
  decide: (check: AuthorizationCheck) => AuthorizationDecision | null,
  options: {
    resolveContext?: CommandRegistration['resolveContext'];
  } = {},
): CommandService {
  const recipes = fixtureManifest({
    id: 'recipes',
    commands: [
      fixtureCommand('recipes', {
        confirm: true,
        contexts: ['global', 'module', 'selection'],
      }),
    ],
  });
  const pantry = fixtureManifest({
    id: 'pantry',
    permissions: ['pantry:read', 'pantry:write'],
    commands: [
      fixtureCommand('pantry', {
        id: 'pantry.add-item',
        title: 'Add pantry item',
        description: 'Add a pantry item.',
        aliases: ['pantry item'],
        permission: 'pantry:write',
        input: {},
        contexts: ['global'],
      }),
    ],
  });
  const recipeCommand = recipes.commands[0];
  const pantryCommand = pantry.commands[0];
  if (recipeCommand === undefined || pantryCommand === undefined) {
    throw new Error('Fixture commands were not parsed.');
  }
  const handlers: CommandRegistration[] = [
    {
      moduleId: 'recipes',
      contract: recipeCommand,
      ...(options.resolveContext === undefined
        ? {}
        : { resolveContext: options.resolveContext }),
      handle: () => {
        calls.handle += 1;
        return Promise.resolve({ ok: true } satisfies JsonObject);
      },
    },
    {
      moduleId: 'pantry',
      contract: pantryCommand,
      handle: () => {
        calls.handle += 1;
        return Promise.resolve({ ok: true });
      },
    },
  ];
  const registry = new CommandRegistry({
    manifests: () => [recipes, pantry],
    handlers: () => handlers,
  });
  registry.onModuleInit();
  return new CommandService(registry, authorizer(decide));
}

function allowAll(): AuthorizationDecision | null {
  return null;
}

function authorizer(
  decide: (check: AuthorizationCheck) => AuthorizationDecision | null,
): AuthorizationService {
  const authorize = (
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> => {
    const denied = decide(check);
    if (denied !== null) {
      return Promise.resolve(denied);
    }
    return Promise.resolve({
      allowed: true,
      request: {
        userId: principal.userId ?? '',
        householdId: principal.activeHouseholdId,
        moduleId: check.moduleId,
        permission: check.permission,
        ...(check.resource === undefined ? {} : { resource: check.resource }),
      },
    });
  };
  return {
    authorizeCommand: authorize,
    authorizeWidget: authorize,
    authorizeSearch: authorize,
  } as unknown as AuthorizationService;
}
