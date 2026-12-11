import {
  VITA_SERVICE_NAME,
  type ApiHealthReport,
  type HealthStatus,
} from '@vita/types';

export function createHealthStatus(): HealthStatus {
  return {
    name: VITA_SERVICE_NAME,
    status: 'ok',
    service: 'api',
  };
}

export function createApiHealthReport(
  database: { status: 'ok' } | { status: 'error'; error: string },
): ApiHealthReport {
  if (database.status === 'ok') {
    return {
      name: VITA_SERVICE_NAME,
      status: 'ok',
      service: 'api',
      checks: { api: 'ok', database: 'ok' },
    };
  }

  const error = database.error.trim();
  if (error === '') {
    throw new Error('Database health error message is empty.');
  }

  return {
    name: VITA_SERVICE_NAME,
    status: 'error',
    service: 'api',
    checks: { api: 'ok', database: 'error' },
    error,
  };
}
