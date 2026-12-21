import { describe, expect, it } from 'vitest';
import type { ApplicationContract } from './application.js';
import type { CommandContract } from './command.js';
import type { EventContract } from './event.js';
import type { AuthorizationRequest, PermissionContract } from './permission.js';
import type { PersistenceContract } from './persistence.js';
import type { SearchContract } from './search.js';
import type { SettingsContract } from './settings.js';
import type { WidgetContract } from './widget.js';
import type { WorkspaceContract, WorkspaceStateDocument } from './workspace.js';
import { parseModuleManifest } from './parse-manifest.js';

describe('nine Vita Core contracts', () => {
  it('exports Application, Command, Widget, Event, Search, and Settings from a manifest', () => {
    const application: ApplicationContract = parseModuleManifest(
      {
        id: 'recipes',
        name: 'Recipes',
        description: 'Create and edit recipes.',
        version: '0.1.0',
        platformVersion: '1',
        icon: 'book-open',
        defaultEnabled: true,
        permissions: ['recipes:read', 'recipes:write'],
        commands: [
          {
            id: 'recipes.add-ingredient',
            title: 'Add ingredient',
            description: 'Add an ingredient to the open recipe.',
            aliases: [],
            moduleId: 'recipes',
            category: 'Recipes',
            contexts: ['route'],
            permission: 'recipes:write',
            input: {},
            contextPolicy: 'resolve',
            confirm: false,
          },
        ],
        widgets: [
          {
            id: 'recipes.recent',
            title: 'Recent',
            description: 'Recent recipes.',
            icon: 'book-open',
            sizes: ['sm'],
            configSchema: {},
            defaultConfig: {},
            configVersion: 1,
            permission: 'recipes:read',
          },
        ],
        searchProviders: [
          {
            id: 'recipes.recipes',
            moduleId: 'recipes',
            recordType: 'recipe',
            permission: 'recipes:read',
            fields: ['title'],
            aliases: ['cookbook'],
          },
        ],
        settings: [
          {
            key: 'recipes.pageSize',
            scope: 'user',
            type: 'integer',
            default: 20,
            description: 'Page size.',
            writePermission: 'recipes:write',
          },
        ],
        events: {
          publishes: [
            {
              name: 'recipes.saved',
              version: 1,
              moduleId: 'recipes',
              payloadSchema: { recipeId: 'string' },
              sensitivity: 'identifiers-only',
              idempotency: 'eventId',
            },
          ],
          subscribes: [],
        },
      },
      'contracts',
    );

    const command: CommandContract | undefined = application.commands[0];
    const widget: WidgetContract | undefined = application.widgets[0];
    const search: SearchContract | undefined = application.searchProviders[0];
    const settings: SettingsContract | undefined = application.settings[0];
    const event: EventContract | undefined = application.events.publishes[0];

    expect(application.id).toBe('recipes');
    expect(command?.contextPolicy).toBe('resolve');
    expect(widget?.sizes).toEqual(['sm']);
    expect(search?.fields).toEqual(['title']);
    expect(settings?.scope).toBe('user');
    expect(event?.sensitivity).toBe('identifiers-only');
  });

  it('exports Workspace, Permission, and Persistence for later registries', () => {
    const state: WorkspaceStateDocument = {
      schemaVersion: 1,
      destination: 'recipes.editor',
      selectedRecordId: null,
      tabs: [],
      filters: {},
      sort: null,
      scroll: 0,
    };
    const workspace: WorkspaceContract = {
      serialize: () => state,
      restore: () => ({ status: 'landing', reason: 'unauthorized' }),
      hasUnsavedChanges: () => false,
    };
    const permission: PermissionContract = {
      permissions: ['recipes:read'],
    };
    const request: AuthorizationRequest = {
      userId: 'user-1',
      householdId: 'household-1',
      moduleId: 'recipes',
      permission: 'recipes:read',
      resource: { type: 'recipe', id: 'recipe-1' },
    };
    const persistence: PersistenceContract = {
      moduleId: 'recipes',
      schemaFile: 'apps/api/prisma/schema/recipes.prisma',
    };

    expect(workspace.restore({}).status).toBe('landing');
    expect(workspace.hasUnsavedChanges()).toBe(false);
    expect(permission.permissions).toEqual(['recipes:read']);
    expect(request.resource?.type).toBe('recipe');
    expect(persistence.schemaFile).toContain(persistence.moduleId);
  });
});
