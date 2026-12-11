import { describe, expect, it } from 'vitest';
import { readWebApiBaseUrl } from './api-base-url';

describe('readWebApiBaseUrl', () => {
  it('reads the configured API URL', () => {
    expect(
      readWebApiBaseUrl({ NEXT_PUBLIC_API_URL: 'http://127.0.0.1:3001/' }),
    ).toBe('http://127.0.0.1:3001');
  });

  it('throws when the API URL is missing', () => {
    expect(() => readWebApiBaseUrl({})).toThrow(
      /NEXT_PUBLIC_API_URL is not set/,
    );
  });
});
