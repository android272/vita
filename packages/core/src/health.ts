import type { HealthStatus } from '@vita/types';

export function createHealthStatus(): HealthStatus {
  return {
    name: 'vita',
    status: 'ok',
    service: 'api',
  };
}
