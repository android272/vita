import { describe, expect, it } from 'vitest';
import { createHealthStatus } from './health.js';

describe('createHealthStatus', () => {
  it('returns the API placeholder status', () => {
    expect(createHealthStatus()).toEqual({
      name: 'vita',
      status: 'ok',
      service: 'api',
    });
  });
});
