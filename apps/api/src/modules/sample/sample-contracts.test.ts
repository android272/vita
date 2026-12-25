import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuthorizationDecision } from '../../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationCheck,
  type AuthorizationPrincipal,
} from '../../authorization/authorization.service.js';
import { CommandRegistry } from '../../commands/command-registry.service.js';
import { CommandService } from '../../commands/command-service.js';
import { bindCommands } from '../../commands/command-registration.js';
import { COMMAND_HANDLERS } from '../../commands/command-catalog.js';
import { bindEvents } from '../../events/event-registration.js';
import {
  EVENT_PUBLISHERS,
  EVENT_SUBSCRIBERS,
} from '../../events/event-catalog.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../../registry/load-modules.js';
import { bindSearchProviders } from '../../search/search-registration.js';
import { SEARCH_PROVIDERS } from '../../search/search-catalog.js';
import { bindWidgets } from '../../widgets/widget-registration.js';
import { WIDGET_PROVIDERS } from '../../widgets/widget-catalog.js';
import { sampleWidgets } from './sample.widgets.js';
import { WidgetRegistry } from '../../widgets/widget-registry.service.js';
import { WidgetService } from '../../widgets/widget-service.js';
import {
  resetSampleDirectory,
  useSampleDirectory,
  type SampleNote,
  type SampleNoteDirectory,
} from './sample-directory.js';
import { sampleManifest } from './sample-manifest.js';
import { PANTRY_GAP } from './sample-note.js';
import { sampleCommands } from './sample.commands.js';

const member: AuthorizationPrincipal = {
  userId: 'user-1',
  activeHouseholdId: 'home-1',
};

describe('sample nine contracts', () => {
  afterEach(() => {
    resetSampleDirectory();
  });

  it('declares every system on the manifest and binds without a Core id branch', () => {
    const manifest = sampleManifest();
    expect(manifest.defaultEnabled).toBe(false);
    expect(manifest.routes.length).toBeGreaterThan(0);
    expect(manifest.commands.length).toBeGreaterThan(0);
    expect(manifest.widgets.length).toBeGreaterThan(0);
    expect(manifest.searchProviders.length).toBeGreaterThan(0);
    expect(manifest.settings.length).toBeGreaterThan(0);
    expect(manifest.events.publishes.length).toBeGreaterThan(0);
    expect(manifest.events.subscribes.length).toBeGreaterThan(0);
    expect(manifest.permissions).toEqual(['sample:read', 'sample:write']);

    const manifests = loadMonorepoModules(repoRootFromModule(import.meta.url));
    expect(bindCommands(manifests, COMMAND_HANDLERS).list()).toHaveLength(
      manifest.commands.length,
    );
    expect(bindWidgets(manifests, WIDGET_PROVIDERS).list()).toHaveLength(
      manifests.reduce((count, entry) => count + entry.widgets.length, 0),
    );
    expect(
      bindSearchProviders(manifests, SEARCH_PROVIDERS).list(),
    ).toHaveLength(
      manifests.reduce(
        (count, entry) => count + entry.searchProviders.length,
        0,
      ),
    );
    const events = bindEvents(manifests, EVENT_PUBLISHERS, EVENT_SUBSCRIBERS);
    expect(
      events.requirePublisher('sample', 'sample.note.saved', 1).moduleId,
    ).toBe('sample');
    expect(events.subscribersFor('sample.note.saved', 1)).toHaveLength(1);

    const root = repoRootFromModule(import.meta.url);
    const offenders = specialCases(join(root, 'apps/api/src')).concat(
      specialCases(join(root, 'packages/ui/src')),
      specialCases(join(root, 'packages/core/src')),
      specialCases(join(root, 'packages/contracts/src')),
      specialCases(join(root, 'apps/web/src')),
    );
    expect(offenders).toEqual([]);
  });

  it('prompts for a note, refuses another module, and confirms a destructive command', async () => {
    const notes = memoryDirectory([
      {
        id: '11111111-1111-4111-8111-111111111111',
        householdId: 'home-1',
        title: 'Reference loaf',
        fileAssetId: null,
        sensitivity: 'STANDARD',
      },
    ]);
    useSampleDirectory(notes);
    const service = commandService();

    const prompt = await service.dispatch(member, 'sample.open-note', {
      input: {},
      confirm: false,
      shell: {
        scope: 'global',
        moduleId: null,
        route: null,
        selectionId: null,
      },
    });
    expect(prompt.status).toBe('prompt');
    if (prompt.status === 'prompt') {
      expect(prompt.missing).toEqual(['noteId']);
    }

    const blocked = await service.dispatch(member, 'sample.open-note', {
      input: { noteId: '11111111-1111-4111-8111-111111111111' },
      confirm: false,
      shell: {
        scope: 'module',
        moduleId: 'pantry',
        route: '/pantry',
        selectionId: null,
      },
    });
    expect(blocked).toMatchObject({
      status: 'unavailable',
    });

    const opened = await service.dispatch(member, 'sample.open-note', {
      input: { noteId: '11111111-1111-4111-8111-111111111111' },
      confirm: false,
      shell: {
        scope: 'selection',
        moduleId: 'sample',
        route: '/sample',
        selectionId: '11111111-1111-4111-8111-111111111111',
      },
    });
    expect(opened).toEqual({
      status: 'completed',
      output: {
        found: true,
        noteId: '11111111-1111-4111-8111-111111111111',
        title: 'Reference loaf',
      },
    });

    const confirm = await service.dispatch(member, 'sample.remove-note', {
      input: { noteId: '11111111-1111-4111-8111-111111111111' },
      confirm: false,
      shell: {
        scope: 'global',
        moduleId: null,
        route: null,
        selectionId: null,
      },
    });
    expect(confirm.status).toBe('confirmation-required');
    expect(notes.removed).toEqual([]);

    const removed = await service.dispatch(member, 'sample.remove-note', {
      input: { noteId: '11111111-1111-4111-8111-111111111111' },
      confirm: true,
      shell: {
        scope: 'global',
        moduleId: null,
        route: null,
        selectionId: null,
      },
    });
    expect(removed).toEqual({
      status: 'completed',
      output: {
        removed: true,
        noteId: '11111111-1111-4111-8111-111111111111',
      },
    });
  });

  it('explains a disabled pantry dependency and omits another household', async () => {
    useSampleDirectory(
      memoryDirectory([
        {
          id: 'note-home',
          householdId: 'home-1',
          title: 'Home note',
          fileAssetId: null,
          sensitivity: 'STANDARD',
        },
        {
          id: 'note-other',
          householdId: 'other',
          title: 'Other household note',
          fileAssetId: null,
          sensitivity: 'STANDARD',
        },
      ]),
    );
    const service = widgetService();
    const data = await service.data(member, 'sample.notes', {
      config: { showPantry: true },
      configVersion: 1,
      configProvided: true,
    });
    expect(data.state).toBe('ready');
    expect(data.rows.map((row) => row.id)).toEqual(['note-home']);
    expect(data.message).toBe(PANTRY_GAP);
    expect(JSON.stringify(data)).not.toContain('Other household note');

    const hidden = await service.data(member, 'sample.notes', {
      config: { showPantry: false },
      configVersion: 1,
      configProvided: true,
    });
    expect(hidden.message).toBeNull();
    expect(hidden.rows).toHaveLength(1);
  });
});

function commandService(): CommandService {
  const manifest = sampleManifest();
  const registry = new CommandRegistry({
    manifests: () => [manifest],
    handlers: () => sampleCommands(),
  });
  registry.onModuleInit();
  return new CommandService(registry, authorizer());
}

function widgetService(): WidgetService {
  const manifest = sampleManifest();
  const registry = new WidgetRegistry({
    manifests: () => [manifest],
    providers: () => sampleWidgets(),
  });
  registry.onModuleInit();
  return new WidgetService(registry, authorizer());
}

function authorizer(): AuthorizationService {
  const authorize = (
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> => {
    if (check.moduleId === 'pantry') {
      return Promise.resolve({
        allowed: false,
        reason: 'module-disabled',
        message: 'Module pantry is disabled.',
        moduleId: 'pantry',
        permission: check.permission,
      });
    }
    return Promise.resolve({
      allowed: true,
      request: {
        userId: principal.userId ?? '',
        householdId: principal.activeHouseholdId,
        moduleId: check.moduleId,
        permission: check.permission,
      },
    });
  };
  return {
    authorizeCommand: authorize,
    authorizeWidget: authorize,
  } as unknown as AuthorizationService;
}

function memoryDirectory(seed: readonly SampleNote[]): SampleNoteDirectory & {
  removed: string[];
} {
  const notes = [...seed];
  const removed: string[] = [];
  return {
    removed,
    list(householdId) {
      return Promise.resolve(
        notes.filter((note) => note.householdId === householdId),
      );
    },
    find(householdId, id) {
      return Promise.resolve(
        notes.find(
          (note) => note.householdId === householdId && note.id === id,
        ) ?? null,
      );
    },
    create(draft) {
      const note: SampleNote = {
        id: 'created',
        householdId: draft.householdId,
        title: draft.title,
        fileAssetId: draft.fileAssetId,
        sensitivity: 'STANDARD',
      };
      notes.push(note);
      return Promise.resolve(note);
    },
    remove(householdId, id) {
      const index = notes.findIndex(
        (note) => note.householdId === householdId && note.id === id,
      );
      if (index < 0) {
        return Promise.resolve(false);
      }
      notes.splice(index, 1);
      removed.push(id);
      return Promise.resolve(true);
    },
    moduleEnabled(moduleId) {
      return Promise.resolve(moduleId !== 'pantry');
    },
  };
}

const SPECIAL_CASE =
  /(?:===|!==)\s*['"]sample['"]|['"]sample['"]\s*(?:===|!==)/;

function specialCases(directory: string): string[] {
  const found: string[] = [];
  walk(directory, found);
  return found;
}

function walk(directory: string, found: string[]): void {
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(directory, entry);
    if (path.includes(`${join('modules', 'sample')}`)) {
      continue;
    }
    const stat = statSync(path);
    if (stat.isDirectory()) {
      walk(path, found);
      continue;
    }
    if (!path.endsWith('.ts') && !path.endsWith('.tsx')) {
      continue;
    }
    if (path.endsWith('.test.ts') || path.endsWith('.test.tsx')) {
      continue;
    }
    const text = readFileSync(path, 'utf8');
    if (SPECIAL_CASE.test(text)) {
      found.push(path);
    }
  }
}
