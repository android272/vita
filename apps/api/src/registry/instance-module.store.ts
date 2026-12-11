export interface StoredInstanceModule {
  moduleId: string;
  enabled: boolean;
}

/** Persistence for per-instance module enablement. */
export interface InstanceModuleStore {
  list(): Promise<StoredInstanceModule[]>;
  findByModuleId(moduleId: string): Promise<StoredInstanceModule | null>;
  insert(moduleId: string, enabled: boolean): Promise<StoredInstanceModule>;
  updateEnabled(
    moduleId: string,
    enabled: boolean,
  ): Promise<StoredInstanceModule>;
}

export const INSTANCE_MODULE_STORE = Symbol('INSTANCE_MODULE_STORE');
