import { describe, expect, it } from 'vitest';
import { createApiHealthReport, createHealthStatus } from './health.js';

describe('createHealthStatus', () => {
  it('returns the API placeholder status', () => {
    expect(createHealthStatus()).toEqual({
      name: 'vita',
      status: 'ok',
      service: 'api',
    });
  });
});

describe('createApiHealthReport', () => {
  it('reports the API and database as ok', () => {
    expect(createApiHealthReport({ status: 'ok' })).toEqual({
      name: 'vita',
      status: 'ok',
      service: 'api',
      checks: { api: 'ok', database: 'ok' },
    });
  });

  it('reports a database error with the caller message', () => {
    expect(
      createApiHealthReport({
        status: 'error',
        error: ' Database is unreachable: connect ECONNREFUSED ',
      }),
    ).toEqual({
      name: 'vita',
      status: 'error',
      service: 'api',
      checks: { api: 'ok', database: 'error' },
      error: 'Database is unreachable: connect ECONNREFUSED',
    });
  });

  it('throws when the database error message is empty', () => {
    expect(() =>
      createApiHealthReport({ status: 'error', error: '  ' }),
    ).toThrow(/error message is empty/);
  });
});
