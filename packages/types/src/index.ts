export const VITA_SERVICE_NAME = 'vita' as const;

export type VitaServiceName = typeof VITA_SERVICE_NAME;

export interface HealthStatus {
  name: VitaServiceName;
  status: 'ok';
  service: 'api';
}

export type HealthCheckState = 'ok' | 'error';

export interface ApiHealthChecks {
  api: 'ok';
  database: HealthCheckState;
  redis: HealthCheckState;
}

export type ApiHealthReport =
  | {
      name: VitaServiceName;
      status: 'ok';
      service: 'api';
      checks: {
        api: 'ok';
        database: 'ok';
        redis: 'ok';
      };
    }
  | {
      name: VitaServiceName;
      status: 'error';
      service: 'api';
      checks: ApiHealthChecks;
      error: string;
    };

/**
 * A capability a module declares. Phase 1 records it and does not enforce it.
 * Examples: `food_log:read`, `pantry:write`, `camera`.
 */
export type ModulePermission = string;

/** Static description of a module. Enabled state is stored per instance. */
export interface ModuleManifest {
  id: string;
  name: string;
  description: string;
  version: string;
  permissions?: readonly ModulePermission[];
}
