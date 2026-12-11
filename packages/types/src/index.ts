export const VITA_SERVICE_NAME = 'vita' as const;

export type VitaServiceName = typeof VITA_SERVICE_NAME;

export interface HealthStatus {
  name: VitaServiceName;
  status: 'ok';
  service: 'api';
}

export type HealthCheckState = 'ok' | 'error';

export type ApiHealthReport =
  | {
      name: VitaServiceName;
      status: 'ok';
      service: 'api';
      checks: {
        api: 'ok';
        database: 'ok';
      };
    }
  | {
      name: VitaServiceName;
      status: 'error';
      service: 'api';
      checks: {
        api: 'ok';
        database: 'error';
      };
      error: string;
    };
