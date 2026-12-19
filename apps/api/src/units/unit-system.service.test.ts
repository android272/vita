import { describe, expect, it } from 'vitest';
import { MemoryInstanceModuleStore } from '../registry/memory-instance-module.store.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import {
  InvalidStoredUnitSystemError,
  UnitSystemService,
} from './unit-system.service.js';
import { UNIT_SYSTEM_SETTING_KEY } from './unit-system-key.js';
import type { UnitSystemSettingStore } from './unit-system.service.js';

class MemoryUnitSystemSettings implements UnitSystemSettingStore {
  readonly rows = new Map<string, unknown>();
  failRead = false;

  async findByKey(key: string): Promise<{ value: unknown } | null> {
    if (this.failRead) {
      throw new Error('database is down');
    }
    if (!this.rows.has(key)) {
      return null;
    }
    return { value: this.rows.get(key) };
  }

  async set(key: string, value: string): Promise<unknown> {
    this.rows.set(key, value);
    return { key, value };
  }
}

describe('UnitSystemService', () => {
  it('defaults a missing instance setting to metric and lets an admin change it', async () => {
    const { service, settings } = await harness();

    expect((await service.read()).instanceDefault).toBe('METRIC');
    expect(settings.rows.has(UNIT_SYSTEM_SETTING_KEY)).toBe(false);

    const updated = await service.setInstanceDefault('IMPERIAL');
    expect(updated.instanceDefault).toBe('IMPERIAL');
    expect(settings.rows.get(UNIT_SYSTEM_SETTING_KEY)).toBe('IMPERIAL');
    expect(updated.modules.find((module) => module.id === 'recipes')).toEqual({
      id: 'recipes',
      override: null,
      effective: 'IMPERIAL',
    });
  });

  it('sets and clears a module override', async () => {
    const { service } = await harness();
    await service.setInstanceDefault('METRIC');

    const set = await service.setModuleOverride('pantry', 'IMPERIAL');
    expect(set).toEqual({
      id: 'pantry',
      override: 'IMPERIAL',
      instanceDefault: 'METRIC',
      effective: 'IMPERIAL',
    });

    const cleared = await service.setModuleOverride('pantry', null);
    expect(cleared.override).toBeNull();
    expect(cleared.effective).toBe('METRIC');
    expect(await service.resolve('pantry')).toBe('METRIC');
  });

  it('resolves a recipe override ahead of the module and the instance', async () => {
    const { service } = await harness();
    await service.setInstanceDefault('METRIC');
    await service.setModuleOverride('recipes', 'IMPERIAL');

    expect(await service.resolve('recipes', null)).toBe('IMPERIAL');
    expect(await service.resolve('recipes', 'METRIC')).toBe('METRIC');
    expect(await service.resolve('shopping')).toBe('METRIC');
  });

  it('rejects a stored instance value that is not a unit system', async () => {
    const { service, settings } = await harness();
    settings.rows.set(UNIT_SYSTEM_SETTING_KEY, { system: 'imperial' });

    await expect(service.read()).rejects.toBeInstanceOf(
      InvalidStoredUnitSystemError,
    );
    await expect(service.read()).rejects.toThrow(/IMPERIAL or METRIC/);
  });

  it('reports a settings read failure instead of guessing', async () => {
    const { service, settings } = await harness();
    settings.failRead = true;
    await expect(service.read()).rejects.toThrow(/could not be read/);
  });
});

async function harness(): Promise<{
  service: UnitSystemService;
  settings: MemoryUnitSystemSettings;
}> {
  const store = new MemoryInstanceModuleStore();
  const registry = new ModuleRegistryService(store);
  await registry.load(loadMonorepoModules(repoRootFromModule(import.meta.url)));
  const settings = new MemoryUnitSystemSettings();
  return { service: new UnitSystemService(settings, registry), settings };
}
