import type { UnitSystem } from '@vita/units';
import {
  InstanceModuleAlreadyExistsError,
  InstanceModuleNotFoundError,
} from './module-errors.js';
import type {
  InstanceModuleStore,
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
    };
    this.rows.set(moduleId, row);
    return { ...row };
  }

  async updateUnitSystem(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<StoredInstanceModule> {
    const existing = this.rows.get(moduleId);
    if (existing === undefined) {
      throw new InstanceModuleNotFoundError(moduleId);
    }
    const row: StoredInstanceModule = {
      moduleId,
      enabled: existing.enabled,
      unitSystem,
    };
    this.rows.set(moduleId, row);
    return { ...row };
  }
}
