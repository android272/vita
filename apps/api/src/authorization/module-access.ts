import { Injectable } from '@nestjs/common';
import { ModuleNotRegisteredError } from '../registry/module-errors.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';

export interface ModuleAccessDescription {
  registered: boolean;
  enabled: boolean;
  permissions: readonly string[];
}

/** Registered module enablement and the permission ids that module declares. */
export interface ModuleAccess {
  describe(moduleId: string): Promise<ModuleAccessDescription>;
}

export const MODULE_ACCESS = Symbol('MODULE_ACCESS');

/**
 * Reads enablement and permission ids from the module registry.
 * An unknown module is not registered. A registry outage is rethrown.
 */
@Injectable()
export class RegistryModuleAccess implements ModuleAccess {
  constructor(private readonly registry: ModuleRegistryService) {}

  async describe(moduleId: string): Promise<ModuleAccessDescription> {
    try {
      const summary = await this.registry.get(moduleId);
      return {
        registered: true,
        enabled: summary.enabled,
        permissions: summary.permissions,
      };
    } catch (error: unknown) {
      if (error instanceof ModuleNotRegisteredError) {
        return {
          registered: false,
          enabled: false,
          permissions: [],
        };
      }
      throw error;
    }
  }
}
