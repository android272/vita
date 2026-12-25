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
  fixtureManifest,
  fixtureSearch,
} from '../platform/manifest-fixture.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import { SEARCH_PROVIDERS } from './search-catalog.js';
import { SearchRegistrationError } from './search-errors.js';
import { bindSearchProviders } from './search-registration.js';
import { SearchRegistry } from './search-registry.service.js';
import { SearchService } from './search-service.js';
import type { SearchProviderRegistration } from './search-types.js';

const member: AuthorizationPrincipal = {
  userId: 'user-a',
  activeHouseholdId: 'home',
};

const OTHER_TITLE = 'Neighbor tomato soup';
const OTHER_SNIPPET = 'neighbor-secret-snippet';
const HIDDEN_TITLE = 'Private soap';
const HIDDEN_SNIPPET = 'private-shopping-snippet';

describe('search registration', () => {
  it('binds a declared provider and rejects a mismatch', () => {
    const manifest = fixtureManifest({
      id: 'recipes',
      searchProviders: [fixtureSearch()],
    });
    const provider = registration(manifest);
    expect(
      bindSearchProviders([manifest], [provider, provider]).list(),
    ).toHaveLength(1);
    expect(() => bindSearchProviders([manifest], [])).toThrow(
      /but has no handler/,
    );
    expect(() =>
      bindSearchProviders([fixtureManifest({ id: 'recipes' })], [provider]),
    ).toThrow(/no matching searchProviders declaration/);
  });

  it('is idempotent and does not keep a failed registration', () => {
    const manifest = fixtureManifest({
      id: 'recipes',
      searchProviders: [fixtureSearch()],
    });
    const provider = registration(manifest);
    const registry = new SearchRegistry({
      manifests: () => [],
      providers: () => [],
    });
    registry.onModuleInit();
    registry.load([manifest], [provider]);
    registry.register([manifest], provider);
    expect(registry.list()).toHaveLength(1);
    expect(() =>
      registry.register([manifest], {
        ...provider,
        contract: { ...provider.contract, recordType: 'note' },
      }),
    ).toThrow(SearchRegistrationError);
    expect(registry.list()[0]?.contract.recordType).toBe('recipe');
  });

  it('fails startup when a declaration has no provider', () => {
    const registry = new SearchRegistry({
      manifests: () => [
        fixtureManifest({
          id: 'recipes',
          searchProviders: [fixtureSearch()],
        }),
      ],
      providers: () => [],
    });
    expect(() => registry.onModuleInit()).toThrow(/has no handler/);
    expect(() => registry.list()).toThrow(/not started/);
  });

  it('binds the sample search provider shipped in the monorepo', () => {
    expect(
      bindSearchProviders(
        loadMonorepoModules(repoRootFromModule(import.meta.url)),
        SEARCH_PROVIDERS,
      )
        .list()
        .map((entry) => entry.contract.id),
    ).toEqual([
      'food-log.entries',
      'meal-planning.entries',
      'pantry.items',
      'recipes.recipes',
      'sample.notes',
      'shopping.items',
    ]);
  });
});

describe('SearchService', () => {
  it('ranks aliases, plurals, and typos, and omits forbidden rows', async () => {
    const calls = { search: 0, pantry: 0 };
    const service = serviceFor(calls, (check) => {
      if (check.moduleId === 'pantry') {
        return denyAuthorization({
          reason: 'module-disabled',
          message: 'Module pantry is disabled.',
          moduleId: check.moduleId,
          permission: check.permission,
        });
      }
      if (check.resource?.type === 'shopping-item') {
        return denyAuthorization({
          reason: 'shopping-item-hidden',
          message: 'Shopping item was not found.',
          moduleId: check.moduleId,
          permission: check.permission,
        });
      }
      return null;
    });

    const groceries = await service.search(member, 'groceries');
    expect(groceries.hits.map((hit) => hit.title)).toEqual(['Milk']);
    expect(calls.pantry).toBe(0);

    const plural = await service.search(member, 'recipes');
    expect(plural.hits.map((hit) => hit.id)).toContain('soup');
    expect(plural.hits.map((hit) => hit.id)).not.toContain('other-soup');

    const fuzzy = await service.search(member, 'tomatos');
    expect(fuzzy.hits.map((hit) => hit.id)).toContain('soup');

    const body = JSON.stringify({ groceries, plural, fuzzy });
    expect(body).not.toContain(OTHER_TITLE);
    expect(body).not.toContain(OTHER_SNIPPET);
    expect(body).not.toContain(HIDDEN_TITLE);
    expect(body).not.toContain(HIDDEN_SNIPPET);
    expect(body).not.toContain('Disabled pantry title');
    expect(groceries).not.toHaveProperty('count');
    expect(groceries.hits).toHaveLength(1);
  });
});

function serviceFor(
  calls: { search: number; pantry: number },
  decide: (check: AuthorizationCheck) => AuthorizationDecision | null,
): SearchService {
  const shopping = fixtureManifest({
    id: 'shopping',
    permissions: ['shopping:read', 'shopping:write'],
    searchProviders: [
      fixtureSearch('shopping', {
        id: 'shopping.items',
        recordType: 'shopping-item',
        permission: 'shopping:read',
        fields: ['name'],
        aliases: ['groceries', 'grocery'],
      }),
    ],
  });
  const recipes = fixtureManifest({
    id: 'recipes',
    searchProviders: [
      fixtureSearch('recipes', { aliases: ['cookbook', 'cooking'] }),
    ],
  });
  const pantry = fixtureManifest({
    id: 'pantry',
    searchProviders: [
      fixtureSearch('pantry', {
        id: 'pantry.items',
        recordType: 'pantry-item',
        permission: 'pantry:read',
        aliases: ['stores'],
      }),
    ],
  });
  const providers: SearchProviderRegistration[] = [
    {
      moduleId: 'shopping',
      contract: required(shopping.searchProviders[0]),
      search: () => {
        calls.search += 1;
        return Promise.resolve([
          {
            id: 'milk',
            title: 'Milk',
            snippet: 'dairy',
            householdId: 'home',
          },
          {
            id: 'soap',
            title: HIDDEN_TITLE,
            snippet: HIDDEN_SNIPPET,
            householdId: 'home',
            resource: { type: 'shopping-item', id: 'soap' },
          },
          {
            id: 'other-milk',
            title: 'Neighbor milk',
            snippet: 'neighbor-milk',
            householdId: 'other-home',
          },
        ]);
      },
    },
    {
      moduleId: 'recipes',
      contract: required(recipes.searchProviders[0]),
      search: () => {
        calls.search += 1;
        return Promise.resolve([
          {
            id: 'soup',
            title: 'Tomato soup',
            snippet: 'bowl',
            householdId: 'home',
            fields: { title: 'Tomato soup' },
          },
          {
            id: 'other-soup',
            title: OTHER_TITLE,
            snippet: OTHER_SNIPPET,
            householdId: 'other-home',
          },
        ]);
      },
    },
    {
      moduleId: 'pantry',
      contract: required(pantry.searchProviders[0]),
      search: () => {
        calls.pantry += 1;
        return Promise.resolve([
          {
            id: 'jar',
            title: 'Disabled pantry title',
            snippet: 'disabled-snippet',
            householdId: 'home',
          },
        ]);
      },
    },
  ];
  const registry = new SearchRegistry({
    manifests: () => [shopping, recipes, pantry],
    providers: () => providers,
  });
  registry.onModuleInit();
  return new SearchService(registry, authorizer(decide));
}

function registration(
  manifest: ReturnType<typeof fixtureManifest>,
): SearchProviderRegistration {
  return {
    moduleId: manifest.id,
    contract: required(manifest.searchProviders[0]),
    search: () => Promise.resolve([]),
  };
}

function required<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error('Fixture search provider was not parsed.');
  }
  return value;
}

function authorizer(
  decide: (check: AuthorizationCheck) => AuthorizationDecision | null,
): AuthorizationService {
  return {
    authorizeSearch: (
      principal: AuthorizationPrincipal,
      check: AuthorizationCheck,
    ) => {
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
    },
  } as unknown as AuthorizationService;
}
