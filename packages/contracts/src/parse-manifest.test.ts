import { describe, expect, it } from 'vitest';
import { MODULE_MANIFEST_DEFAULTS } from './defaults.js';
import { ModuleManifestParseError } from './manifest-error.js';
import { parseModuleManifest } from './parse-manifest.js';

const source = 'test-manifest';

const v1 = {
  id: 'sample',
  name: 'Sample',
  description: 'Reference module.',
  version: '0.0.0',
};

describe('parseModuleManifest v1 defaults', () => {
  it('loads a v1 manifest and fills the documented defaults', () => {
    expect(parseModuleManifest(v1, source)).toEqual({
      id: 'sample',
      name: 'Sample',
      description: 'Reference module.',
      version: '0.0.0',
      platformVersion: '1',
      icon: 'box',
      defaultEnabled: false,
      categories: [],
      aliases: [],
      permissions: [],
      defaultSensitivity: 'STANDARD',
      mandatorySensitivity: 'STANDARD',
      capabilities: [],
      accessProfiles: [],
      routes: [],
      commands: [],
      widgets: [],
      searchProviders: [],
      settings: [],
      events: { publishes: [], subscribes: [] },
      notifications: { events: [] },
    });
    expect(MODULE_MANIFEST_DEFAULTS).toEqual({
      platformVersion: '1',
      icon: 'box',
      defaultEnabled: false,
      defaultSensitivity: 'STANDARD',
      mandatorySensitivity: 'STANDARD',
    });
  });

  it('keeps a v1 permission list and still fills the other defaults', () => {
    const parsed = parseModuleManifest(
      {
        ...v1,
        id: 'food-log',
        version: '0.1.0',
        permissions: ['food_log:read', 'camera'],
      },
      source,
    );

    expect(parsed.permissions).toEqual(['food_log:read', 'camera']);
    expect(parsed.defaultEnabled).toBe(false);
    expect(parsed.platformVersion).toBe('1');
    expect(parsed.routes).toEqual([]);
  });

  it('parses optional capabilities and access profiles onto primitives', () => {
    const parsed = parseModuleManifest(
      {
        ...v1,
        permissions: ['sample:read', 'sample:write'],
        capabilities: [
          {
            id: 'view-notes',
            label: 'View notes',
            permissions: ['sample:read'],
          },
        ],
        accessProfiles: [
          {
            id: 'view-only',
            label: 'View only',
            capabilities: ['view-notes'],
          },
        ],
      },
      source,
    );
    expect(parsed.capabilities).toEqual([
      {
        id: 'view-notes',
        label: 'View notes',
        permissions: ['sample:read'],
      },
    ]);
    expect(parsed.accessProfiles[0]?.id).toBe('view-only');
  });

  it('does not share default arrays between parses', () => {
    const first = parseModuleManifest(v1, source);
    (first.categories as string[]).push('kitchen');

    expect(first.categories).toEqual(['kitchen']);
    expect(parseModuleManifest(v1, source).categories).toEqual([]);
  });

  it('parses its own output again', () => {
    const parsed = parseModuleManifest(fullManifest(), source);
    expect(parseModuleManifest(parsed, source)).toEqual(parsed);
  });
});

describe('parseModuleManifest v2 fields', () => {
  it('accepts the manifest fields from MODULES.md sections 3 to 12', () => {
    expect(parseModuleManifest(fullManifest(), source)).toEqual({
      ...fullManifest(),
      defaultSensitivity: 'STANDARD',
      mandatorySensitivity: 'STANDARD',
      notifications: { events: [] },
    });
  });

  it('parses declared notification events and defaults preview to identifiers-only', () => {
    const parsed = parseModuleManifest(
      {
        ...v1,
        notifications: {
          events: [{ name: 'sample.note.saved' }],
        },
      },
      source,
    );
    expect(parsed.notifications.events).toEqual([
      { name: 'sample.note.saved', preview: 'identifiers-only' },
    ]);
  });

  it('lets a module subscribe to another module event', () => {
    const parsed = parseModuleManifest(
      {
        ...v1,
        id: 'pantry',
        permissions: ['pantry:write'],
        events: {
          publishes: [],
          subscribes: [
            {
              name: 'shopping.item.purchased',
              version: 1,
              moduleId: 'shopping',
              payloadSchema: { shoppingItemId: 'string' },
              sensitivity: 'identifiers-only',
              idempotency: 'eventId',
            },
          ],
        },
      },
      source,
    );

    expect(parsed.events.subscribes[0]).toMatchObject({
      name: 'shopping.item.purchased',
      moduleId: 'shopping',
    });
  });
});

describe('parseModuleManifest rejections', () => {
  it('rejects an unknown field', () => {
    expect(() => parseModuleManifest({ ...v1, enabled: true }, source)).toThrow(
      ModuleManifestParseError,
    );
    expect(() => parseModuleManifest({ ...v1, enabled: true }, source)).toThrow(
      /Unknown field "enabled"/,
    );
  });

  it('rejects an unknown nested field', () => {
    expect(() =>
      parseModuleManifest(
        {
          ...v1,
          id: 'recipes',
          permissions: ['recipes:read'],
          commands: [{ ...command(), handler: 'run' }],
        },
        source,
      ),
    ).toThrow(/commands\[0\] has unknown field "handler"/);
  });

  it('rejects a manifest that is not an object', () => {
    expect(() => parseModuleManifest([], source)).toThrow(
      /Manifest must be a JSON object/,
    );
    expect(() => parseModuleManifest(null, source)).toThrow(
      ModuleManifestParseError,
    );
  });

  it('rejects an id that is not kebab-case', () => {
    expect(() =>
      parseModuleManifest({ ...v1, id: 'MealPlanning' }, source),
    ).toThrow(/id "MealPlanning" must be lowercase kebab-case/);
  });

  it('rejects an id that is too long', () => {
    expect(() =>
      parseModuleManifest({ ...v1, id: 'a'.repeat(65) }, source),
    ).toThrow(/at most 64 characters/);
  });

  it('rejects a version that is not major.minor.patch', () => {
    expect(() => parseModuleManifest({ ...v1, version: '1' }, source)).toThrow(
      /major\.minor\.patch/,
    );
  });

  it('rejects an unsupported platformVersion', () => {
    expect(() =>
      parseModuleManifest({ ...v1, platformVersion: '2' }, source),
    ).toThrow(
      /platformVersion "2" is not supported\. Supported platformVersion values: "1"\./,
    );
    expect(() =>
      parseModuleManifest({ ...v1, platformVersion: 1 }, source),
    ).toThrow(/platformVersion 1 is not supported/);
  });

  it('rejects an icon that is not a Lucide kebab-case name', () => {
    expect(() =>
      parseModuleManifest({ ...v1, icon: 'BookOpen' }, source),
    ).toThrow(/Lucide icon name in kebab-case/);
  });

  it('rejects a defaultEnabled value that is not a boolean', () => {
    expect(() =>
      parseModuleManifest({ ...v1, defaultEnabled: 'true' }, source),
    ).toThrow(/defaultEnabled must be a boolean/);
  });

  it('rejects a duplicate permission', () => {
    expect(() =>
      parseModuleManifest(
        { ...v1, permissions: ['sample:read', 'sample:read'] },
        source,
      ),
    ).toThrow(/permission "sample:read" is listed more than once/);
  });

  it('rejects a permission that is not lowercase', () => {
    expect(() =>
      parseModuleManifest({ ...v1, permissions: ['Sample:read'] }, source),
    ).toThrow(/each permission must be lowercase/);
  });

  it('rejects a command whose permission was not declared', () => {
    expect(() =>
      parseModuleManifest(
        {
          ...v1,
          id: 'recipes',
          permissions: ['recipes:read'],
          commands: [{ ...command(), permission: 'recipes:admin' }],
        },
        source,
      ),
    ).toThrow(
      /commands\[0\]\.permission "recipes:admin" is not declared in permissions/,
    );
  });

  it('rejects a command id from another module', () => {
    expect(() =>
      parseModuleManifest(
        {
          ...v1,
          id: 'recipes',
          permissions: ['recipes:read'],
          commands: [
            { ...command(), id: 'pantry.add-item', moduleId: 'pantry' },
          ],
        },
        source,
      ),
    ).toThrow(
      /commands\[0\]\.id "pantry\.add-item" must look like "recipes\.name"/,
    );
  });

  it('rejects a widget size that is not supported', () => {
    expect(() =>
      parseModuleManifest(
        {
          ...v1,
          id: 'recipes',
          permissions: ['recipes:read'],
          widgets: [{ ...widget(), sizes: ['xl'] }],
        },
        source,
      ),
    ).toThrow(/widgets\[0\]\.sizes\[0\] "xl" is not supported/);
  });

  it('rejects an event sensitivity other than identifiers-only', () => {
    expect(() =>
      parseModuleManifest(
        {
          ...v1,
          id: 'recipes',
          events: {
            publishes: [{ ...publishedEvent(), sensitivity: 'health' }],
            subscribes: [],
          },
        },
        source,
      ),
    ).toThrow(/events\.publishes\[0\]\.sensitivity "health" is not supported/);
  });

  it('rejects a published event owned by another module', () => {
    expect(() =>
      parseModuleManifest(
        {
          ...v1,
          id: 'recipes',
          events: {
            publishes: [
              {
                ...publishedEvent(),
                name: 'shopping.item.purchased',
                moduleId: 'shopping',
              },
            ],
            subscribes: [],
          },
        },
        source,
      ),
    ).toThrow(/must match the manifest id "recipes"/);
  });

  it('rejects a setting default that does not match its type', () => {
    expect(() =>
      parseModuleManifest(
        {
          ...v1,
          id: 'recipes',
          permissions: ['recipes:write'],
          settings: [{ ...setting(), default: '20' }],
        },
        source,
      ),
    ).toThrow(/settings\[0\]\.default must match type "integer"/);
  });
});

function fullManifest(): Record<string, unknown> {
  return {
    id: 'recipes',
    name: 'Recipes',
    description: 'Create, edit, and search recipes.',
    version: '0.1.0',
    platformVersion: '1',
    icon: 'book-open',
    defaultEnabled: true,
    categories: ['kitchen'],
    aliases: ['cookbook', 'cooking'],
    permissions: ['recipes:read', 'recipes:write'],
    capabilities: [],
    accessProfiles: [],
    routes: [
      {
        id: 'recipes.list',
        path: '/recipes',
        label: 'Recipes',
        aliases: ['cookbook'],
        permission: 'recipes:read',
        deepLink: true,
        workspaceRestore: 'landing',
        parent: null,
      },
      {
        id: 'recipes.editor',
        path: '/recipes/:id',
        label: 'Recipe',
        aliases: [],
        permission: 'recipes:read',
        deepLink: true,
        workspaceRestore: 'restore',
        parent: 'recipes.list',
      },
    ],
    commands: [command()],
    widgets: [widget()],
    searchProviders: [
      {
        id: 'recipes.recipes',
        moduleId: 'recipes',
        recordType: 'recipe',
        permission: 'recipes:read',
        fields: ['title', 'ingredients'],
        aliases: ['cookbook'],
      },
    ],
    settings: [setting()],
    events: {
      publishes: [publishedEvent()],
      subscribes: [],
    },
  };
}

function command(): Record<string, unknown> {
  return {
    id: 'recipes.add-ingredient',
    title: 'Add ingredient',
    description: 'Add an ingredient to a recipe.',
    aliases: ['add item'],
    moduleId: 'recipes',
    category: 'Recipes',
    contexts: ['route', 'selection'],
    permission: 'recipes:write',
    input: { recipeId: 'string' },
    contextPolicy: 'prompt',
    confirm: false,
  };
}

function widget(): Record<string, unknown> {
  return {
    id: 'recipes.recent',
    title: 'Recent recipes',
    description: 'Recipes opened recently.',
    icon: 'book-open',
    sizes: ['sm', 'md'],
    configSchema: { limit: 'number' },
    defaultConfig: { limit: 5 },
    configVersion: 1,
    permission: 'recipes:read',
  };
}

function setting(): Record<string, unknown> {
  return {
    key: 'recipes.pageSize',
    scope: 'user',
    type: 'integer',
    default: 20,
    description: 'How many recipes to show.',
    writePermission: 'recipes:write',
  };
}

function publishedEvent(): Record<string, unknown> {
  return {
    name: 'recipes.saved',
    version: 1,
    moduleId: 'recipes',
    payloadSchema: { recipeId: 'string' },
    sensitivity: 'identifiers-only',
    idempotency: 'eventId',
  };
}
