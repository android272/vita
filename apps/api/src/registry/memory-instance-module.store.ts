import type { UnitSystem } from '@vita/units';
import { coherentModuleUnitSystem } from '../units/dimension-unit-system.js';
import {
  InstanceModuleAlreadyExistsError,
  InstanceModuleNotFoundError,
} from './module-errors.js';
import type {
  InstanceModuleStore,
  ModuleDimensionOverrides,
  StoredInstanceModule,
} from './instance-module.store.js';

/** In-memory store for registry tests. The API uses InstanceModuleRepository. */
export class MemoryInstanceModuleStore implements InstanceModuleStore {
  readonly rows = new Map<string, StoredInstanceModule>();

  async list(): Promise<StoredInstanceModule[]> {
    return [...this.rows.values()]
      .map((row) => ({ ...row }))
      .sort((left, right) => left.moduleId.localeCompare(right.moduleId));
  }

  async findByModuleId(moduleId: string): Promise<StoredInstanceModule | null> {
    const row = this.rows.get(moduleId);
    return row === undefined ? null : { ...row };
  }

  async insert(
    moduleId: string,
    enabled: boolean,
  ): Promise<StoredInstanceModule> {
    if (this.rows.has(moduleId)) {
      throw new InstanceModuleAlreadyExistsError(moduleId);
    }
    const row: StoredInstanceModule = {
      moduleId,
      enabled,
      unitSystem: null,
      volumeUnitSystem: null,
      weightUnitSystem: null,
      lengthUnitSystem: null,
    };
    this.rows.set(moduleId, row);
    return { ...row };
  }

  async updateEnabled(
    moduleId: string,
    enabled: boolean,
  ): Promise<StoredInstanceModule> {
    const existing = this.rows.get(moduleId);
    if (existing === undefined) {
      throw new InstanceModuleNotFoundError(moduleId);
    }
    const row: StoredInstanceModule = {
      moduleId,
      enabled,
      unitSystem: existing.unitSystem,
      volumeUnitSystem: existing.volumeUnitSystem,
      weightUnitSystem: existing.weightUnitSystem,
      lengthUnitSystem: existing.lengthUnitSystem,
    };
    this.rows.set(moduleId, row);
    return { ...row };
  }

  async updateUnitSystem(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<StoredInstanceModule> {
    return this.updateDimensionUnitSystems(moduleId, {
      volumeUnitSystem: unitSystem,
      weightUnitSystem: unitSystem,
      lengthUnitSystem: unitSystem,
    });
  }

  async updateDimensionUnitSystems(
    moduleId: string,
    overrides: ModuleDimensionOverrides,
  ): Promise<StoredInstanceModule> {
    const existing = this.rows.get(moduleId);
    if (existing === undefined) {
      throw new InstanceModuleNotFoundError(moduleId);
    }
    const row: StoredInstanceModule = {
      moduleId,
      enabled: existing.enabled,
      volumeUnitSystem: overrides.volumeUnitSystem,
      weightUnitSystem: overrides.weightUnitSystem,
      lengthUnitSystem: overrides.lengthUnitSystem,
      unitSystem: coherentModuleUnitSystem({
        volume: overrides.volumeUnitSystem,
        weight: overrides.weightUnitSystem,
        length: overrides.lengthUnitSystem,
      }),
    };
    this.rows.set(moduleId, row);
    return { ...row };
  }
}
