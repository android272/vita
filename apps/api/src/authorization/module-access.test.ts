import { parseModuleManifest, type ModuleManifest } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import { MemoryInstanceModuleStore } from '../registry/memory-instance-module.store.js';
import { ModuleRegistryUnavailableError } from '../registry/module-errors.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import { RegistryModuleAccess } from './module-access.js';

describe('RegistryModuleAccess', () => {
  it('returns the permission ids the manifest declares', async () => {
    const access = new RegistryModuleAccess(await registry());
    await expect(access.describe('recipes')).resolves.toEqual({
      registered: true,
      enabled: true,
      permissions: ['recipes:read', 'recipes:write'],
    });
  });

  it('reports a disabled module without dropping its permissions', async () => {
    const modules = await registry();
    await modules.setEnabled('recipes', false);
    const access = new RegistryModuleAccess(modules);
    await expect(access.describe('recipes')).resolves.toEqual({
      registered: true,
      enabled: false,
      permissions: ['recipes:read', 'recipes:write'],
    });
  });

  it('reports an unknown module as not registered', async () => {
    const access = new RegistryModuleAccess(await registry());
    await expect(access.describe('notes')).resolves.toEqual({
      registered: false,
      enabled: false,
      permissions: [],
    });
  });

  it('rethrows a registry outage without the database URL', async () => {
    const store = new MemoryInstanceModuleStore();
    const modules = new ModuleRegistryService(store);
    await modules.load([recipesManifest()]);
    store.findByModuleId = () =>
      Promise.reject(
        new Error('connect ECONNREFUSED postgresql://vita:secret@db/vita'),
      );
    const access = new RegistryModuleAccess(modules);

    await expect(access.describe('recipes')).rejects.toBeInstanceOf(
      ModuleRegistryUnavailableError,
    );
    await expect(access.describe('recipes')).rejects.toThrow(
      /postgresql:\/\/\*\*\*/,
    );
    await expect(access.describe('recipes')).rejects.not.toThrow(/secret/);
  });
});

function recipesManifest(): ModuleManifest {
  return parseModuleManifest(
    {
      id: 'recipes',
      name: 'Recipes',
      description: 'Recipes.',
      version: '0.1.0',
      defaultEnabled: true,
      permissions: ['recipes:read', 'recipes:write'],
    },
    'recipes',
  );
}

async function registry(): Promise<ModuleRegistryService> {
  const modules = new ModuleRegistryService(new MemoryInstanceModuleStore());
  await modules.load([recipesManifest()]);
  return modules;
}
