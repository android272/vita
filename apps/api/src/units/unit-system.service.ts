import { Injectable } from '@nestjs/common';
import type {
  ModuleUnitSystemDetail,
  ModuleUnitSystemSetting,
  UnitSystemSettings,
} from '@vita/types';
import {
  InvalidUnitSystemError,
  isUnitSystem,
  resolveUnitSystem,
  type UnitSystem,
} from '@vita/units';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import { UNIT_SYSTEM_SETTING_KEY } from './unit-system-key.js';

export class InvalidStoredUnitSystemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidStoredUnitSystemError';
  }
}

/** Reads and writes the instance unitSystem setting. */
export interface UnitSystemSettingStore {
  findByKey(key: string): Promise<{ value: unknown } | null>;
  set(key: string, value: string): Promise<unknown>;
}

/**
 * Instance default plus per-module overrides.
 * A missing instance row is METRIC, the same default as a missing locale.
 * A stored value that is not IMPERIAL or METRIC is an error, not a guess.
 */
@Injectable()
export class UnitSystemService {
  constructor(
    private readonly settings: UnitSystemSettingStore,
    private readonly registry: ModuleRegistryService,
  ) {}

  async read(): Promise<UnitSystemSettings> {
    const instanceDefault = await this.readInstanceDefault();
    const stored = await this.registry.listUnitSystems();
    const modules: ModuleUnitSystemSetting[] = stored.map((module) => ({
      id: module.id,
      override: module.unitSystem,
      effective: resolveUnitSystem({
        moduleOverride: module.unitSystem,
        instanceDefault,
      }),
    }));
    return { instanceDefault, modules };
  }

  async setInstanceDefault(
    unitSystem: UnitSystem,
  ): Promise<UnitSystemSettings> {
    assertUnitSystem(unitSystem);
    await this.settings.set(UNIT_SYSTEM_SETTING_KEY, unitSystem);
    return this.read();
  }

  async readModule(moduleId: string): Promise<ModuleUnitSystemDetail> {
    const instanceDefault = await this.readInstanceDefault();
    const override = await this.registry.getUnitSystem(moduleId);
    return {
      id: moduleId,
      override,
      instanceDefault,
      effective: resolveUnitSystem({
        moduleOverride: override,
        instanceDefault,
      }),
    };
  }

  async setModuleOverride(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<ModuleUnitSystemDetail> {
    if (unitSystem !== null) {
      assertUnitSystem(unitSystem);
    }
    await this.registry.setUnitSystem(moduleId, unitSystem);
    return this.readModule(moduleId);
  }

  /**
   * System a recipe in `moduleId` should display in.
   * Recipe override, then that module's override, then the instance default.
   */
  async resolve(
    moduleId: string,
    recipeOverride?: UnitSystem | null,
  ): Promise<UnitSystem> {
    const instanceDefault = await this.readInstanceDefault();
    const moduleOverride = await this.registry.getUnitSystem(moduleId);
    return resolveUnitSystem({
      recipeOverride,
      moduleOverride,
      instanceDefault,
    });
  }

  private async readInstanceDefault(): Promise<UnitSystem> {
    let row: { value: unknown } | null;
    try {
      row = await this.settings.findByKey(UNIT_SYSTEM_SETTING_KEY);
    } catch (error: unknown) {
      throw new InvalidStoredUnitSystemError(
        `Instance setting ${UNIT_SYSTEM_SETTING_KEY} could not be read: ${errorMessage(error)}`,
      );
    }
    if (row === null) {
      return 'METRIC';
    }
    if (typeof row.value === 'string' && isUnitSystem(row.value)) {
      return row.value;
    }
    throw new InvalidStoredUnitSystemError(
      `Instance setting ${UNIT_SYSTEM_SETTING_KEY} must be IMPERIAL or METRIC.`,
    );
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
