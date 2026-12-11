import { ApiClientError } from '@vita/core';
import { describe, expect, it } from 'vitest';
import { moduleLoadErrorMessage } from './module-load-error';

describe('moduleLoadErrorMessage', () => {
  it('uses the API client message', () => {
    const error = new ApiClientError('GET /modules failed (503).', {
      status: 503,
      url: 'http://localhost:3001/modules',
    });
    expect(moduleLoadErrorMessage(error)).toBe('GET /modules failed (503).');
  });

  it('uses a plain Error message', () => {
    expect(
      moduleLoadErrorMessage(new Error('NEXT_PUBLIC_API_URL is not set.')),
    ).toBe('NEXT_PUBLIC_API_URL is not set.');
  });

  it('does not invent a cause when the thrown value has no message', () => {
    expect(moduleLoadErrorMessage('nope')).toBe('Could not load modules.');
  });
});
