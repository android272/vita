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
  fixtureManifest,
  fixtureWidget,
} from '../platform/manifest-fixture.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import { WIDGET_PROVIDERS } from './widget-catalog.js';
import { WidgetRegistrationError } from './widget-errors.js';
import { bindWidgets } from './widget-registration.js';
import { WidgetRegistry } from './widget-registry.service.js';
import { WidgetService } from './widget-service.js';
import type { WidgetProviderRegistration } from './widget-types.js';

const member: AuthorizationPrincipal = {
  userId: 'user-a',
  activeHouseholdId: 'home',
};

const HIDDEN_TITLE = 'Hidden pantry jar';
const HIDDEN_SNIPPET = 'private-pantry-snippet';
const OTHER_TITLE = 'Other household milk';
const OTHER_SNIPPET = 'other-household-snippet';

describe('widget registration', () => {
  it('binds a declared widget and rejects a mismatch', () => {
    const manifest = fixtureManifest({
      id: 'recipes',
      widgets: [fixtureWidget()],
    });
    const provider = registration(manifest);
    expect(bindWidgets([manifest], [provider, provider]).list()).toHaveLength(
      1,
    );

    expect(() => bindWidgets([manifest], [])).toThrow(/but has no handler/);
    expect(() =>
      bindWidgets([fixtureManifest({ id: 'recipes' })], [provider]),
    ).toThrow(/no matching widgets declaration/);
  });

  it('is idempotent and does not keep a failed registration', () => {
    const manifest = fixtureManifest({
      id: 'recipes',
      widgets: [fixtureWidget()],
    });
    const provider = registration(manifest);
    const registry = new WidgetRegistry({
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
        contract: { ...provider.contract, title: 'Other' },
      }),
    ).toThrow(WidgetRegistrationError);
    expect(registry.list().map((entry) => entry.contract.title)).toEqual([
      'Low stock',
    ]);
  });

  it('fails startup when a declaration has no provider', () => {
    const registry = new WidgetRegistry({
      manifests: () => [
        fixtureManifest({ id: 'recipes', widgets: [fixtureWidget()] }),
      ],
      providers: () => [],
    });
    expect(() => registry.onModuleInit()).toThrow(/has no handler/);
    expect(() => registry.list()).toThrow(/not started/);
  });

  it('binds the sample widget shipped in the monorepo', () => {
    expect(
      bindWidgets(
        loadMonorepoModules(repoRootFromModule(import.meta.url)),
        WIDGET_PROVIDERS,
      )
        .list()
        .map((entry) => entry.contract.id),
    ).toEqual(['food-log.recent', 'recipes.recent', 'sample.notes']);
  });
});

describe('WidgetService', () => {
  it('omits a disabled module and rows the caller cannot access', async () => {
    const calls = { provide: 0 };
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

    const listed = await service.list(member);
    expect(listed.map((widget) => widget.id)).toEqual(['recipes.low-stock']);
    expect(calls.provide).toBe(0);

    await expect(
      service.data(member, 'pantry.stock', {
        config: undefined,
        configVersion: undefined,
        configProvided: false,
      }),
    ).rejects.toThrow(/disabled/);
    expect(calls.provide).toBe(0);

    const data = await service.data(member, 'recipes.low-stock', {
      config: undefined,
      configVersion: undefined,
      configProvided: false,
    });
    expect(data.state).toBe('ready');
    expect(data.rows).toEqual([
      { id: 'visible', title: 'Visible oats', snippet: 'oats' },
    ]);
    expect(data).not.toHaveProperty('count');
    const body = JSON.stringify(data);
    expect(body).not.toContain(HIDDEN_TITLE);
    expect(body).not.toContain(HIDDEN_SNIPPET);
    expect(body).not.toContain(OTHER_TITLE);
    expect(body).not.toContain(OTHER_SNIPPET);
    expect(calls.provide).toBe(1);
  });

  it('discards a config that fails validation and uses the default', async () => {
    const seen: JsonObject[] = [];
    const manifest = fixtureManifest({
      id: 'recipes',
      widgets: [
        fixtureWidget('recipes', {
          configSchema: { limit: 'number' },
          defaultConfig: { limit: 3 },
        }),
      ],
    });
    const widget = manifest.widgets[0];
    if (widget === undefined) {
      throw new Error('Fixture widget was not parsed.');
    }
    const registry = new WidgetRegistry({
      manifests: () => [manifest],
      providers: () => [
        {
          moduleId: 'recipes',
          contract: widget,
          provide: ({ config }) => {
            seen.push(config);
            return Promise.resolve({ state: 'empty' });
          },
        },
      ],
    });
    registry.onModuleInit();
    const service = new WidgetService(
      registry,
      authorizer(() => null),
    );
    const data = await service.data(member, widget.id, {
      config: { limit: 'nope' },
      configVersion: 1,
      configProvided: true,
    });
    expect(data.configDiscarded).toBe(true);
    expect(data.config).toEqual({ limit: 3 });
    expect(data.state).toBe('empty');
    expect(seen).toEqual([{ limit: 3 }]);
  });
});

function serviceFor(
  calls: { provide: number },
  decide: (check: AuthorizationCheck) => AuthorizationDecision | null,
): WidgetService {
  const recipes = fixtureManifest({
    id: 'recipes',
    widgets: [fixtureWidget()],
  });
  const pantry = fixtureManifest({
    id: 'pantry',
    widgets: [
      fixtureWidget('pantry', {
        id: 'pantry.stock',
        title: 'Pantry stock',
        description: 'What is in the pantry.',
        permission: 'pantry:read',
      }),
    ],
  });
  const recipeWidget = recipes.widgets[0];
  const pantryWidget = pantry.widgets[0];
  if (recipeWidget === undefined || pantryWidget === undefined) {
    throw new Error('Fixture widgets were not parsed.');
  }
  const providers: WidgetProviderRegistration[] = [
    {
      moduleId: 'recipes',
      contract: recipeWidget,
      provide: () => {
        calls.provide += 1;
        return Promise.resolve({
          state: 'ready',
          rows: [
            {
              id: 'visible',
              title: 'Visible oats',
              snippet: 'oats',
              householdId: 'home',
            },
            {
              id: 'hidden',
              title: HIDDEN_TITLE,
              snippet: HIDDEN_SNIPPET,
              householdId: 'home',
              resource: { type: 'shopping-item', id: 'hidden' },
            },
            {
              id: 'other',
              title: OTHER_TITLE,
              snippet: OTHER_SNIPPET,
              householdId: 'other-home',
            },
          ],
        });
      },
    },
    {
      moduleId: 'pantry',
      contract: pantryWidget,
      provide: () => {
        calls.provide += 1;
        return Promise.resolve({
          state: 'ready',
          rows: [
            {
              id: 'secret',
              title: 'Disabled pantry title',
              householdId: 'home',
            },
          ],
        });
      },
    },
  ];
  const registry = new WidgetRegistry({
    manifests: () => [recipes, pantry],
    providers: () => providers,
  });
  registry.onModuleInit();
  return new WidgetService(registry, authorizer(decide));
}

function registration(
  manifest: ReturnType<typeof fixtureManifest>,
): WidgetProviderRegistration {
  const widget = manifest.widgets[0];
  if (widget === undefined) {
    throw new Error('Fixture manifest is missing a widget.');
  }
  return {
    moduleId: manifest.id,
    contract: widget,
    provide: () => Promise.resolve({ state: 'empty' }),
  };
}

function authorizer(
  decide: (check: AuthorizationCheck) => AuthorizationDecision | null,
): AuthorizationService {
  return {
    authorizeWidget: (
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
