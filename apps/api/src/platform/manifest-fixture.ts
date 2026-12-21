import {
  parseModuleManifest,
  type CommandContract,
  type ModuleManifest,
  type SearchContract,
  type WidgetContract,
} from '@vita/contracts';

/** A parsed manifest for registry tests. Production catalogs do not use this. */
export function fixtureManifest(input: {
  id: string;
  permissions?: readonly string[];
  commands?: readonly CommandContract[];
  widgets?: readonly WidgetContract[];
  searchProviders?: readonly SearchContract[];
}): ModuleManifest {
  return parseModuleManifest(
    {
      id: input.id,
      name: input.id,
      description: 'Fixture module.',
      version: '0.1.0',
      platformVersion: '1',
      defaultEnabled: true,
      permissions: input.permissions ?? [
        `${input.id}:read`,
        `${input.id}:write`,
      ],
      commands: input.commands ?? [],
      widgets: input.widgets ?? [],
      searchProviders: input.searchProviders ?? [],
    },
    input.id,
  );
}

export function fixtureCommand(
  moduleId = 'recipes',
  overrides: Partial<CommandContract> = {},
): CommandContract {
  return {
    id: `${moduleId}.add-ingredient`,
    title: 'Add ingredient',
    description: 'Add an ingredient to the open recipe.',
    aliases: ['add ingredient'],
    category: 'recipe',
    contexts: ['global', 'selection'],
    permission: `${moduleId}:write`,
    input: { recipeId: 'string' },
    contextPolicy: 'resolve',
    confirm: false,
    ...overrides,
    moduleId,
  };
}

export function fixtureWidget(
  moduleId = 'recipes',
  overrides: Partial<WidgetContract> = {},
): WidgetContract {
  return {
    id: `${moduleId}.low-stock`,
    title: 'Low stock',
    description: 'Ingredients that are running low.',
    icon: 'book-open',
    sizes: ['sm', 'md'],
    configSchema: {},
    defaultConfig: {},
    configVersion: 1,
    permission: `${moduleId}:read`,
    ...overrides,
  };
}

export function fixtureSearch(
  moduleId = 'recipes',
  overrides: Partial<SearchContract> = {},
): SearchContract {
  return {
    id: `${moduleId}.recipes`,
    recordType: 'recipe',
    permission: `${moduleId}:read`,
    fields: ['title'],
    aliases: ['cookbook'],
    ...overrides,
    moduleId,
  };
}
