import type { UnitSystem } from '@vita/units';

export interface StoredInstanceModule {
  moduleId: string;
  enabled: boolean;
  /**
   * Preset mirror. Non-null only when volume, weight, and length overrides
   * are the same system. Null when they differ or are all unset.
   */
  unitSystem: UnitSystem | null;
  /** Null inherits the instance volume default. */
  volumeUnitSystem: UnitSystem | null;
  /** Null inherits the instance weight default. */
  weightUnitSystem: UnitSystem | null;
  /** Null inherits the instance length default. */
  lengthUnitSystem: UnitSystem | null;
}

export interface ModuleDimensionOverrides {
  volumeUnitSystem: UnitSystem | null;
  weightUnitSystem: UnitSystem | null;
  lengthUnitSystem: UnitSystem | null;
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
  updateDimensionUnitSystems(
    moduleId: string,
    overrides: ModuleDimensionOverrides,
  ): Promise<StoredInstanceModule>;
}

export const INSTANCE_MODULE_STORE = Symbol('INSTANCE_MODULE_STORE');
