import { parseModuleManifest } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import {
  fixtureCommand,
  fixtureManifest,
} from '../platform/manifest-fixture.js';
import { COMMAND_HANDLERS } from './command-catalog.js';
import { CommandRegistrationError } from './command-errors.js';
import { bindCommands } from './command-registration.js';
import { CommandRegistry } from './command-registry.service.js';
import type { CommandRegistration } from './command-types.js';

describe('bindCommands', () => {
  it('binds a command declared on the manifest', () => {
    const manifest = manifestWith(fixtureCommand());
    const handler = registration(manifest);
    const bound = bindCommands([manifest], [handler, handler]);

    expect(bound.list().map((entry) => entry.contract.id)).toEqual([
      'recipes.add-ingredient',
    ]);
    expect(bound.require('recipes.add-ingredient').moduleId).toBe('recipes');
  });

  it('fails when a declared command has no handler', () => {
    expect(() => bindCommands([manifestWith(fixtureCommand())], [])).toThrow(
      /but has no handler/,
    );
  });

  it('fails when a handler has no manifest declaration', () => {
    const manifest = fixtureManifest({ id: 'recipes' });
    expect(() =>
      bindCommands([manifest], [registration(manifestWith(fixtureCommand()))]),
    ).toThrow(/no matching commands declaration/);
  });

  it('fails when the registered contract does not match the manifest', () => {
    const manifest = manifestWith(fixtureCommand());
    const handler = registration(manifest);
    handler.contract = { ...handler.contract, title: 'Different title' };

    expect(() => bindCommands([manifest], [handler])).toThrow(
      /does not match the manifest declaration \(title\)/,
    );
  });

  it('fails startup when declarations and handlers disagree and leaves no catalog', () => {
    const registry = new CommandRegistry({
      manifests: () => [manifestWith(fixtureCommand())],
      handlers: () => [],
    });

    expect(() => registry.onModuleInit()).toThrow(CommandRegistrationError);
    expect(() => registry.list()).toThrow(/not started/);
  });

  it('is idempotent and keeps the previous catalog when a later bind fails', () => {
    const manifest = manifestWith(fixtureCommand());
    const handler = registration(manifest);
    const registry = new CommandRegistry({
      manifests: () => [],
      handlers: () => [],
    });
    registry.onModuleInit();
    registry.load([manifest], [handler]);
    registry.register([manifest], handler);

    expect(registry.list()).toHaveLength(1);

    expect(() =>
      registry.register([manifest], {
        ...handler,
        contract: { ...handler.contract, title: 'Other' },
      }),
    ).toThrow(CommandRegistrationError);
    expect(registry.list().map((entry) => entry.contract.title)).toEqual([
      'Add ingredient',
    ]);

    expect(() =>
      registry.register([fixtureManifest({ id: 'recipes' })], handler),
    ).toThrow(/no matching commands declaration/);
    expect(registry.list()).toHaveLength(1);
  });

  it('binds the sample commands shipped in the monorepo', () => {
    const bound = bindCommands(
      loadMonorepoModules(repoRootFromModule(import.meta.url)),
      COMMAND_HANDLERS,
    );
    expect(bound.list().map((entry) => entry.contract.id)).toEqual([
      'sample.open-note',
      'sample.remove-note',
    ]);
  });
});

function manifestWith(command: ReturnType<typeof fixtureCommand>) {
  return parseModuleManifest(
    {
      id: 'recipes',
      name: 'Recipes',
      description: 'Fixture module.',
      version: '0.1.0',
      platformVersion: '1',
      defaultEnabled: true,
      permissions: ['recipes:read', 'recipes:write'],
      commands: [command],
    },
    'recipes',
  );
}

function registration(
  manifest: ReturnType<typeof manifestWith>,
): CommandRegistration {
  const command = manifest.commands[0];
  if (command === undefined) {
    throw new Error('Fixture manifest is missing a command.');
  }
  return {
    moduleId: 'recipes',
    contract: command,
    handle: () => Promise.resolve({ ok: true }),
  };
}
