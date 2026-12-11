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
  it('reports the API, database, and Redis as ok', () => {
    expect(
      createApiHealthReport({
        database: { status: 'ok' },
        redis: { status: 'ok' },
      }),
    ).toEqual({
      name: 'vita',
      status: 'ok',
      service: 'api',
      checks: { api: 'ok', database: 'ok', redis: 'ok' },
    });
  });

  it('reports a database error and leaves Redis ok', () => {
    expect(
      createApiHealthReport({
        database: {
          status: 'error',
          error: ' Database is unreachable: connect ECONNREFUSED ',
        },
        redis: { status: 'ok' },
      }),
    ).toEqual({
      name: 'vita',
      status: 'error',
      service: 'api',
      checks: { api: 'ok', database: 'error', redis: 'ok' },
      error: 'Database is unreachable: connect ECONNREFUSED',
    });
  });

  it('reports a Redis error and leaves the database ok', () => {
    expect(
      createApiHealthReport({
        database: { status: 'ok' },
        redis: {
          status: 'error',
          error: 'Redis is unreachable: connect ECONNREFUSED 127.0.0.1:6379',
        },
      }),
    ).toEqual({
      name: 'vita',
      status: 'error',
      service: 'api',
      checks: { api: 'ok', database: 'ok', redis: 'error' },
      error: 'Redis is unreachable: connect ECONNREFUSED 127.0.0.1:6379',
    });
  });

  it('joins database and Redis errors', () => {
    expect(
      createApiHealthReport({
        database: {
          status: 'error',
          error: 'Database is unreachable: connect ECONNREFUSED',
        },
        redis: {
          status: 'error',
          error: 'Redis is unreachable: connect ECONNREFUSED',
        },
      }),
    ).toEqual({
      name: 'vita',
      status: 'error',
      service: 'api',
      checks: { api: 'ok', database: 'error', redis: 'error' },
      error:
        'Database is unreachable: connect ECONNREFUSED Redis is unreachable: connect ECONNREFUSED',
    });
  });

  it('throws when a dependency error message is empty', () => {
    expect(() =>
      createApiHealthReport({
        database: { status: 'error', error: '  ' },
        redis: { status: 'ok' },
      }),
    ).toThrow(/Database health error message is empty/);
    expect(() =>
      createApiHealthReport({
        database: { status: 'ok' },
        redis: { status: 'error', error: '' },
      }),
    ).toThrow(/Redis health error message is empty/);
  });
});
