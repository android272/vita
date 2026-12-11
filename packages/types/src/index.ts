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
