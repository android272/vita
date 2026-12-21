import type { ModuleManifest } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import type {
  InstanceModuleStore,
  StoredInstanceModule,
} from './instance-module.store.js';
import { MemoryInstanceModuleStore } from './memory-instance-module.store.js';
import { ModuleRegistryUnavailableError } from './module-errors.js';
import { parseModuleManifest } from './module-manifest.js';
import { ModuleRegistryService } from './module-registry.service.js';

describe('ModuleRegistryService', () => {
  it('enables modules from each manifest defaultEnabled', async () => {
    const registry = await loadedRegistry(new MemoryInstanceModuleStore());
    const modules = await registry.list();

    expect(modules.map((module) => module.id)).toEqual([
      'food-log',
      'meal-planning',
      'pantry',
      'recipes',
      'sample',
      'shopping',
    ]);
    expect(modules.find((module) => module.id === 'recipes')?.enabled).toBe(
      true,
    );
    expect(modules.find((module) => module.id === 'pantry')?.enabled).toBe(
      true,
    );
    expect(
      modules.find((module) => module.id === 'meal-planning')?.enabled,
    ).toBe(true);
    expect(modules.find((module) => module.id === 'shopping')?.enabled).toBe(
      true,
    );
    expect(modules.find((module) => module.id === 'food-log')?.enabled).toBe(
      true,
    );
    expect(modules.find((module) => module.id === 'sample')?.enabled).toBe(
      false,
    );
    expect(
      modules.find((module) => module.id === 'recipes')?.permissions,
    ).toEqual(['recipes:read', 'recipes:write']);
  });

  it('registers a sample module that was not in the initial load', async () => {
    const registry = await loadedRegistry(
      new MemoryInstanceModuleStore(),
      kitchenManifests(),
    );

    const registered = await registry.register(
      manifest('sample', ['sample:read']),
    );

    expect(registered).toMatchObject({
      id: 'sample',
      enabled: false,
      permissions: ['sample:read'],
    });
    const listed = await registry.list();
    expect(listed.map((module) => module.id)).toContain('sample');
    expect(listed.find((module) => module.id === 'sample')?.enabled).toBe(
      false,
    );
  });

  it('disables a module and enables it again', async () => {
    const registry = await loadedRegistry(new MemoryInstanceModuleStore());

    expect((await registry.setEnabled('recipes', false)).enabled).toBe(false);
    await expect(registry.requireEnabled('recipes')).rejects.toThrow(
      /Module recipes is disabled/,
    );

    expect((await registry.setEnabled('recipes', true)).enabled).toBe(true);
    await expect(registry.requireEnabled('recipes')).resolves.toBeUndefined();
    expect(
      (await registry.list()).find((module) => module.id === 'recipes')
        ?.enabled,
    ).toBe(true);
  });

  it('leaves stored enabled flags alone when the registry restarts', async () => {
    const store = new MemoryInstanceModuleStore();
    const first = await loadedRegistry(store);
    await first.setEnabled('shopping', false);
    await first.setEnabled('sample', true);

    const second = await loadedRegistry(store);
    const modules = await second.list();

    expect(modules.find((module) => module.id === 'shopping')?.enabled).toBe(
      false,
    );
    expect(modules.find((module) => module.id === 'sample')?.enabled).toBe(
      true,
    );
    expect(modules.find((module) => module.id === 'recipes')?.enabled).toBe(
      true,
    );
  });

  it('keeps a stored flag when defaultEnabled disagrees, including a lost insert race', async () => {
    const store = new MemoryInstanceModuleStore();
    await store.insert('recipes', false);
    let listings = 0;
    const racing: InstanceModuleStore = {
      async list() {
        listings += 1;
        if (listings === 1) {
          return [];
        }
        return store.list();
      },
      findByModuleId: (moduleId) => store.findByModuleId(moduleId),
      insert: (moduleId, enabled) => store.insert(moduleId, enabled),
      updateEnabled: (moduleId, enabled) =>
        store.updateEnabled(moduleId, enabled),
      updateUnitSystem: (moduleId, unitSystem) =>
        store.updateUnitSystem(moduleId, unitSystem),
      updateDimensionUnitSystems: (moduleId, overrides) =>
        store.updateDimensionUnitSystems(moduleId, overrides),
    };
    const registry = new ModuleRegistryService(racing);
    await registry.load(catalog());

    expect(
      (await registry.list()).find((module) => module.id === 'recipes')
        ?.enabled,
    ).toBe(false);
    expect(store.rows.get('recipes')?.enabled).toBe(false);
  });

  it('rejects an unknown module and a duplicate registration', async () => {
    const registry = await loadedRegistry(new MemoryInstanceModuleStore());

    await expect(registry.setEnabled('notes', true)).rejects.toThrow(
      /Module notes is not registered/,
    );
    await expect(registry.register(manifest('recipes'))).rejects.toThrow(
      /Module recipes is already registered/,
    );
  });

  it('reports a missing stored row instead of assuming the default', async () => {
    const store = new MemoryInstanceModuleStore();
    const registry = await loadedRegistry(store);
    store.rows.delete('recipes');

    await expect(registry.list()).rejects.toThrow(
      /Enabled state for module recipes is missing/,
    );
  });

  it('keeps the process up when enabled state cannot be read at startup', async () => {
    const store = new FailingInstanceModuleStore();
    const registry = new ModuleRegistryService(store);

    await registry.onModuleInit();

    await expect(registry.list()).rejects.toBeInstanceOf(
      ModuleRegistryUnavailableError,
    );
    await expect(registry.list()).rejects.toThrow(/postgresql:\/\/\*\*\*/);
    await expect(registry.list()).rejects.not.toThrow(/secret/);
  });

  it('does not let a caller mutate the stored permissions', async () => {
    const registry = await loadedRegistry(new MemoryInstanceModuleStore());
    const first = await registry.list();
    first
      .find((module) => module.id === 'recipes')
      ?.permissions.push('recipes:admin');

    const second = await registry.list();
    expect(
      second.find((module) => module.id === 'recipes')?.permissions,
    ).toEqual(['recipes:read', 'recipes:write']);
  });

  it('keeps a module unit system when the module is disabled and enabled', async () => {
    const registry = await loadedRegistry(new MemoryInstanceModuleStore());

    expect(
      (await registry.setUnitSystem('recipes', 'IMPERIAL')).unitSystem,
    ).toBe('IMPERIAL');
    await registry.setEnabled('recipes', false);
    expect(await registry.getUnitSystem('recipes')).toBe('IMPERIAL');
    await registry.setEnabled('recipes', true);
    expect(
      (await registry.listUnitSystems()).find(
        (module) => module.id === 'recipes',
      )?.unitSystem,
    ).toBe('IMPERIAL');

    expect((await registry.setUnitSystem('recipes', null)).unitSystem).toBe(
      null,
    );
    expect(await registry.getUnitSystem('recipes')).toBeNull();
  });

  it('rejects an unknown module unit system update', async () => {
    const registry = await loadedRegistry(new MemoryInstanceModuleStore());
    await expect(registry.setUnitSystem('notes', 'METRIC')).rejects.toThrow(
      /Module notes is not registered/,
    );
  });

  it('refuses to list before load', async () => {
    const registry = new ModuleRegistryService(new MemoryInstanceModuleStore());
    await expect(registry.list()).rejects.toThrow(
      /Module registry has not loaded/,
    );
  });
});

class FailingInstanceModuleStore extends MemoryInstanceModuleStore {
  override async list(): Promise<StoredInstanceModule[]> {
    throw new Error(
      'connect ECONNREFUSED postgresql://vita:secret@127.0.0.1:5432/vita',
    );
  }
}

function kitchenManifests(): ModuleManifest[] {
  return [
    manifest('recipes', ['recipes:read', 'recipes:write'], true),
    manifest('pantry', ['pantry:read', 'pantry:write'], true),
    manifest('meal-planning', ['meal_plan:read', 'meal_plan:write'], true),
    manifest('shopping', ['shopping:read', 'shopping:write'], true),
    manifest('food-log', ['food_log:read', 'food_log:write'], true),
  ];
}

function catalog(): ModuleManifest[] {
  return [...kitchenManifests(), manifest('sample', ['sample:read'])];
}

function manifest(
  id: string,
  permissions?: string[],
  defaultEnabled = false,
): ModuleManifest {
  return parseModuleManifest(
    {
      id,
      name: id,
      description: `${id} module.`,
      version: '0.1.0',
      defaultEnabled,
      ...(permissions === undefined ? {} : { permissions }),
    },
    id,
  );
}

async function loadedRegistry(
  store: MemoryInstanceModuleStore,
  manifests: readonly ModuleManifest[] = catalog(),
): Promise<ModuleRegistryService> {
  const registry = new ModuleRegistryService(store);
  await registry.load(manifests);
  return registry;
}
