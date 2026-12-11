import { describe, expect, it } from 'vitest';
import { normalizeApiBaseUrl, readApiBaseUrl } from './api-base-url.js';

describe('readApiBaseUrl', () => {
  it('reads NEXT_PUBLIC_API_URL and strips a trailing slash', () => {
    expect(
      readApiBaseUrl({ NEXT_PUBLIC_API_URL: 'http://localhost:3001/' }),
    ).toBe('http://localhost:3001');
  });

  it('throws when the variable is missing', () => {
    expect(() => readApiBaseUrl({})).toThrow(/NEXT_PUBLIC_API_URL is not set/);
    expect(() => readApiBaseUrl({ NEXT_PUBLIC_API_URL: '   ' })).toThrow(
      /NEXT_PUBLIC_API_URL is not set/,
    );
  });
});

describe('normalizeApiBaseUrl', () => {
  it('keeps a path prefix and drops the trailing slash', () => {
    expect(normalizeApiBaseUrl('https://vita.example/api/')).toBe(
      'https://vita.example/api',
    );
  });

  it('rejects credentials, non-http schemes, and queries', () => {
    expect(() => normalizeApiBaseUrl('')).toThrow(/empty/);
    expect(() => normalizeApiBaseUrl('not a url')).toThrow(/not a valid URL/);
    expect(() =>
      normalizeApiBaseUrl('http://user:secret@localhost:3001'),
    ).toThrow(/credentials/);
    expect(() => normalizeApiBaseUrl('ftp://localhost')).toThrow(
      /http or https/,
    );
    expect(() => normalizeApiBaseUrl('http://localhost:3001?x=1')).toThrow(
      /query or hash/,
    );
  });
});
