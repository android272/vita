import type { UnitSystem } from '@vita/units';

export interface StoredInstanceModule {
  moduleId: string;
  enabled: boolean;
  /** Null inherits the instance unitSystem setting. */
  unitSystem: UnitSystem | null;
}

/** Persistence for per-instance module enablement and settings. */
export interface InstanceModuleStore {
  list(): Promise<StoredInstanceModule[]>;
  findByModuleId(moduleId: string): Promise<StoredInstanceModule | null>;
  insert(moduleId: string, enabled: boolean): Promise<StoredInstanceModule>;
  updateEnabled(
    moduleId: string,
    enabled: boolean,
  ): Promise<StoredInstanceModule>;
  updateUnitSystem(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<StoredInstanceModule>;
}

export const INSTANCE_MODULE_STORE = Symbol('INSTANCE_MODULE_STORE');
