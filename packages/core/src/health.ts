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

type DependencyCheck = { status: 'ok' } | { status: 'error'; error: string };

export function createApiHealthReport(input: {
  database: DependencyCheck;
  redis: DependencyCheck;
}): ApiHealthReport {
  const databaseError = failureMessage('Database', input.database);
  const redisError = failureMessage('Redis', input.redis);
  const errors = [databaseError, redisError].filter(
    (message): message is string => message !== undefined,
  );

  if (errors.length === 0) {
    return {
      name: VITA_SERVICE_NAME,
      status: 'ok',
      service: 'api',
      checks: { api: 'ok', database: 'ok', redis: 'ok' },
    };
  }

  return {
    name: VITA_SERVICE_NAME,
    status: 'error',
    service: 'api',
    checks: {
      api: 'ok',
      database: input.database.status,
      redis: input.redis.status,
    },
    error: errors.join(' '),
  };
}

function failureMessage(
  label: string,
  check: DependencyCheck,
): string | undefined {
  if (check.status === 'ok') {
    return undefined;
  }

  const error = check.error.trim();
  if (error === '') {
    throw new Error(`${label} health error message is empty.`);
  }

  return error;
}
