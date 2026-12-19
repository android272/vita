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
import {
  LENGTH_UNIT_SYSTEM_KEY,
  UNIT_SYSTEM_SETTING_KEY,
  VOLUME_UNIT_SYSTEM_KEY,
  WEIGHT_UNIT_SYSTEM_KEY,
} from './unit-system-key.js';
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

  async setMany(
    entries: readonly { key: string; value: string }[],
  ): Promise<void> {
    for (const entry of entries) {
      await this.set(entry.key, entry.value);
    }
  }
}

describe('UnitSystemService', () => {
  it('defaults a missing instance setting to metric and lets an admin change it', async () => {
    const { service, settings } = await harness();

    expect((await service.read()).instanceDefault).toBe('METRIC');
    expect(settings.rows.has(UNIT_SYSTEM_SETTING_KEY)).toBe(false);

    const updated = await service.setInstanceDefault('IMPERIAL');
    expect(updated.instanceDefault).toBe('IMPERIAL');
    expect(updated.defaults).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(settings.rows.get(UNIT_SYSTEM_SETTING_KEY)).toBe('IMPERIAL');
    expect(settings.rows.get(VOLUME_UNIT_SYSTEM_KEY)).toBe('IMPERIAL');
    expect(settings.rows.get(WEIGHT_UNIT_SYSTEM_KEY)).toBe('IMPERIAL');
    expect(settings.rows.get(LENGTH_UNIT_SYSTEM_KEY)).toBe('IMPERIAL');
    expect(updated.modules.find((module) => module.id === 'recipes')).toEqual({
      id: 'recipes',
      override: null,
      effective: 'IMPERIAL',
      overrides: { volume: null, weight: null, length: null },
      effectiveSystems: {
        volume: 'IMPERIAL',
        weight: 'IMPERIAL',
        length: 'IMPERIAL',
      },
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
      defaults: { volume: 'METRIC', weight: 'METRIC', length: 'METRIC' },
      overrides: {
        volume: 'IMPERIAL',
        weight: 'IMPERIAL',
        length: 'IMPERIAL',
      },
      effectiveSystems: {
        volume: 'IMPERIAL',
        weight: 'IMPERIAL',
        length: 'IMPERIAL',
      },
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

  it('keeps a legacy preset when the dimension keys are missing', async () => {
    const { service, settings } = await harness();
    settings.rows.set(UNIT_SYSTEM_SETTING_KEY, 'IMPERIAL');

    const read = await service.read();
    expect(read.defaults).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(read.instanceDefault).toBe('IMPERIAL');
  });

  it('stores each dimension and resolves recipe, module, then instance', async () => {
    const { service } = await harness();
    await service.applyInstanceUpdate({
      unitSystem: 'IMPERIAL',
      weightUnitSystem: 'METRIC',
    });
    await service.applyModuleUpdate('recipes', {
      volumeUnitSystem: 'METRIC',
      lengthUnitSystem: null,
    });

    const read = await service.read();
    expect(read.defaults).toEqual({
      volume: 'IMPERIAL',
      weight: 'METRIC',
      length: 'IMPERIAL',
    });
    expect(read.instanceDefault).toBe('IMPERIAL');
    const recipes = read.modules.find((module) => module.id === 'recipes');
    expect(recipes?.overrides).toEqual({
      volume: 'METRIC',
      weight: null,
      length: null,
    });
    expect(recipes?.override).toBeNull();
    expect(recipes?.effectiveSystems).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'IMPERIAL',
    });

    expect(await service.resolveDimension('recipes', 'volume', null)).toBe(
      'METRIC',
    );
    expect(await service.resolveDimension('recipes', 'weight')).toBe('METRIC');
    expect(await service.resolveDimension('recipes', 'length', 'METRIC')).toBe(
      'METRIC',
    );
    expect(await service.resolveDimension('shopping', 'volume', 'METRIC')).toBe(
      'METRIC',
    );
    expect(await service.resolve('recipes')).toBe('METRIC');

    const cleared = await service.applyModuleUpdate('recipes', {
      volumeUnitSystem: null,
    });
    expect(cleared.overrides.volume).toBeNull();
    expect(cleared.effectiveSystems.volume).toBe('IMPERIAL');
  });

  it('rejects a stored dimension value that is not a unit system', async () => {
    const { service, settings } = await harness();
    settings.rows.set(WEIGHT_UNIT_SYSTEM_KEY, 'pounds');
    await expect(service.read()).rejects.toThrow(
      /weightUnitSystem must be IMPERIAL or METRIC/,
    );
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
