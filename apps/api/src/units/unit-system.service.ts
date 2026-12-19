import { Injectable } from '@nestjs/common';
import type {
  ModuleUnitSystemDetail,
  ModuleUnitSystemSetting,
  UnitDimensionDefaults,
  UnitDimensionOverrides,
  UnitSystemSettings,
} from '@vita/types';
import {
  InvalidUnitSystemError,
  isUnitSettingDimension,
  isUnitSystem,
  resolveUnitSystemForDimension,
  resolveUnitSystems,
  type UnitSettingDimension,
  type UnitSystem,
  type UnitSystemLevel,
} from '@vita/units';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import {
  applyInstanceUnitUpdate,
  applyModuleUnitUpdate,
  coherentModuleUnitSystem,
  instanceUpdateSpecifiesAll,
  legacyUnitSystemPreset,
  moduleOverrideLevel,
  moduleUpdateSpecifiesAll,
  type DimensionOverrideUpdate,
  type DimensionOverrides,
  type DimensionUnitUpdate,
} from './dimension-unit-system.js';
import {
  LENGTH_UNIT_SYSTEM_KEY,
  UNIT_SYSTEM_SETTING_KEY,
  VOLUME_UNIT_SYSTEM_KEY,
  WEIGHT_UNIT_SYSTEM_KEY,
  instanceUnitSystemEntries,
} from './unit-system-key.js';

export class InvalidStoredUnitSystemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidStoredUnitSystemError';
  }
}

/** Reads and writes the instance unit-system settings. */
export interface UnitSystemSettingStore {
  findByKey(key: string): Promise<{ value: unknown } | null>;
  set(key: string, value: string): Promise<unknown>;
  setMany(entries: readonly { key: string; value: string }[]): Promise<void>;
}

const METRIC_DEFAULTS: UnitDimensionDefaults = {
  volume: 'METRIC',
  weight: 'METRIC',
  length: 'METRIC',
};

/**
 * Instance defaults for volume, weight, and length, plus per-module overrides.
 * A missing instance row is METRIC, the same default as a missing locale.
 * A stored value that is not IMPERIAL or METRIC is an error, not a guess.
 * A missing dimension key falls back to the legacy unitSystem key, then METRIC.
 */
@Injectable()
export class UnitSystemService {
  constructor(
    private readonly settings: UnitSystemSettingStore,
    private readonly registry: ModuleRegistryService,
  ) {}

  async read(): Promise<UnitSystemSettings> {
    const defaults = await this.readDefaults();
    const stored = await this.registry.listUnitSystems();
    const modules: ModuleUnitSystemSetting[] = stored.map((module) =>
      moduleSetting(module.id, overridesFromState(module), defaults),
    );
    return {
      instanceDefault: legacyUnitSystemPreset(defaults),
      defaults,
      modules,
    };
  }

  async setInstanceDefault(
    unitSystem: UnitSystem,
  ): Promise<UnitSystemSettings> {
    return this.applyInstanceUpdate({ unitSystem });
  }

  async applyInstanceUpdate(
    update: DimensionUnitUpdate,
  ): Promise<UnitSystemSettings> {
    assertInstanceUpdate(update);
    const current = instanceUpdateSpecifiesAll(update)
      ? METRIC_DEFAULTS
      : await this.readDefaults();
    const next = applyInstanceUnitUpdate(current, update);
    assertDefaults(next);
    await this.writeDefaults(next);
    return this.read();
  }

  async readModule(moduleId: string): Promise<ModuleUnitSystemDetail> {
    const defaults = await this.readDefaults();
    const stored = await this.registry.getModuleUnitSystems(moduleId);
    return moduleDetail(moduleId, overridesFromState(stored), defaults);
  }

  async setModuleOverride(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<ModuleUnitSystemDetail> {
    return this.applyModuleUpdate(moduleId, { unitSystem });
  }

  async applyModuleUpdate(
    moduleId: string,
    update: DimensionOverrideUpdate,
  ): Promise<ModuleUnitSystemDetail> {
    assertModuleUpdate(update);
    const current = moduleUpdateSpecifiesAll(update)
      ? { volume: null, weight: null, length: null }
      : overridesFromState(await this.registry.getModuleUnitSystems(moduleId));
    const next = applyModuleUnitUpdate(current, update);
    assertOverrides(next);
    await this.registry.setDimensionUnitSystems(moduleId, {
      volumeUnitSystem: next.volume,
      weightUnitSystem: next.weight,
      lengthUnitSystem: next.length,
    });
    return this.readModule(moduleId);
  }

  /**
   * System a recipe in `moduleId` should display in when every dimension
   * uses one system. A hybrid household reports volume's effective system.
   * Prefer `resolveDimension` when the quantity has a dimension.
   */
  async resolve(
    moduleId: string,
    recipeOverride?: UnitSystem | null,
  ): Promise<UnitSystem> {
    const systems = await this.resolveDimensions(moduleId, recipeOverride);
    return legacyUnitSystemPreset(systems);
  }

  async resolveDimension(
    moduleId: string,
    dimension: UnitSettingDimension,
    itemOverride?: UnitSystem | null,
  ): Promise<UnitSystem> {
    if (!isUnitSettingDimension(dimension)) {
      throw new Error(
        `Unknown unit dimension "${String(dimension)}". Expected volume, weight, or length.`,
      );
    }
    const systems = await this.resolutionSources(moduleId, itemOverride);
    return resolveUnitSystemForDimension(dimension, systems);
  }

  async resolveDimensions(
    moduleId: string,
    itemOverride?: UnitSystemLevel,
  ): Promise<UnitDimensionDefaults> {
    return resolveUnitSystems(
      await this.resolutionSources(moduleId, itemOverride),
    );
  }

  private async resolutionSources(
    moduleId: string,
    itemOverride: UnitSystemLevel | undefined,
  ): Promise<{
    recipeOverride: UnitSystemLevel | undefined;
    moduleOverride: UnitSystemLevel;
    instanceDefault: UnitDimensionDefaults;
  }> {
    const instanceDefault = await this.readDefaults();
    const stored = await this.registry.getModuleUnitSystems(moduleId);
    return {
      recipeOverride: itemOverride,
      moduleOverride: moduleOverrideLevel(overridesFromState(stored)),
      instanceDefault,
    };
  }

  private async readDefaults(): Promise<UnitDimensionDefaults> {
    const preset = await this.readStoredSystem(UNIT_SYSTEM_SETTING_KEY);
    const volume = await this.readStoredSystem(VOLUME_UNIT_SYSTEM_KEY);
    const weight = await this.readStoredSystem(WEIGHT_UNIT_SYSTEM_KEY);
    const length = await this.readStoredSystem(LENGTH_UNIT_SYSTEM_KEY);
    return {
      volume: volume ?? preset ?? 'METRIC',
      weight: weight ?? preset ?? 'METRIC',
      length: length ?? preset ?? 'METRIC',
    };
  }

  private async writeDefaults(defaults: UnitDimensionDefaults): Promise<void> {
    try {
      await this.settings.setMany(instanceUnitSystemEntries(defaults));
    } catch (error: unknown) {
      throw new InvalidStoredUnitSystemError(
        `Instance unit system settings could not be saved: ${errorMessage(error)}`,
      );
    }
  }

  private async readStoredSystem(key: string): Promise<UnitSystem | null> {
    let row: { value: unknown } | null;
    try {
      row = await this.settings.findByKey(key);
    } catch (error: unknown) {
      throw new InvalidStoredUnitSystemError(
        `Instance setting ${key} could not be read: ${errorMessage(error)}`,
      );
    }
    if (row === null) {
      return null;
    }
    if (typeof row.value === 'string' && isUnitSystem(row.value)) {
      return row.value;
    }
    throw new InvalidStoredUnitSystemError(
      `Instance setting ${key} must be IMPERIAL or METRIC.`,
    );
  }
}

function overridesFromState(module: {
  volumeUnitSystem: UnitSystem | null;
  weightUnitSystem: UnitSystem | null;
  lengthUnitSystem: UnitSystem | null;
}): DimensionOverrides {
  return {
    volume: module.volumeUnitSystem,
    weight: module.weightUnitSystem,
    length: module.lengthUnitSystem,
  };
}

function moduleSetting(
  id: string,
  overrides: UnitDimensionOverrides,
  defaults: UnitDimensionDefaults,
): ModuleUnitSystemSetting {
  const effectiveSystems = resolveUnitSystems({
    moduleOverride: overrides,
    instanceDefault: defaults,
  });
  return {
    id,
    override: coherentModuleUnitSystem(overrides),
    effective: legacyUnitSystemPreset(effectiveSystems),
    overrides,
    effectiveSystems,
  };
}

function moduleDetail(
  id: string,
  overrides: UnitDimensionOverrides,
  defaults: UnitDimensionDefaults,
): ModuleUnitSystemDetail {
  const setting = moduleSetting(id, overrides, defaults);
  return {
    id: setting.id,
    override: setting.override,
    instanceDefault: legacyUnitSystemPreset(defaults),
    effective: setting.effective,
    defaults,
    overrides: setting.overrides,
    effectiveSystems: setting.effectiveSystems,
  };
}

function assertInstanceUpdate(update: DimensionUnitUpdate): void {
  if (update.unitSystem !== undefined) {
    assertUnitSystem(update.unitSystem);
  }
  if (update.volumeUnitSystem !== undefined) {
    assertUnitSystem(update.volumeUnitSystem);
  }
  if (update.weightUnitSystem !== undefined) {
    assertUnitSystem(update.weightUnitSystem);
  }
  if (update.lengthUnitSystem !== undefined) {
    assertUnitSystem(update.lengthUnitSystem);
  }
}

function assertModuleUpdate(update: DimensionOverrideUpdate): void {
  assertNullable(update.unitSystem);
  assertNullable(update.volumeUnitSystem);
  assertNullable(update.weightUnitSystem);
  assertNullable(update.lengthUnitSystem);
}

function assertDefaults(defaults: UnitDimensionDefaults): void {
  assertUnitSystem(defaults.volume);
  assertUnitSystem(defaults.weight);
  assertUnitSystem(defaults.length);
}

function assertOverrides(overrides: DimensionOverrides): void {
  assertNullable(overrides.volume);
  assertNullable(overrides.weight);
  assertNullable(overrides.length);
}

function assertNullable(value: UnitSystem | null | undefined): void {
  if (value !== undefined && value !== null) {
    assertUnitSystem(value);
  }
}

function assertUnitSystem(value: UnitSystem): void {
  if (!isUnitSystem(value)) {
    throw new InvalidUnitSystemError(typeof value === 'string' ? value : '');
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message.trim();
  }
  return 'Unknown database error';
}
