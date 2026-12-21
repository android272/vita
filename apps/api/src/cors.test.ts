import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WEB_ORIGIN,
  readAllowedWebOrigin,
  webCorsOptions,
} from './cors.js';

describe('readAllowedWebOrigin', () => {
  it('uses the dev web origin when WEB_ORIGIN is missing', () => {
    expect(readAllowedWebOrigin(undefined)).toBe(DEFAULT_WEB_ORIGIN);
    expect(readAllowedWebOrigin('  ')).toBe(DEFAULT_WEB_ORIGIN);
  });

  it('accepts an http or https origin', () => {
    expect(readAllowedWebOrigin('https://vita.example/')).toBe(
      'https://vita.example',
    );
  });

  it('throws when the value is not an origin', () => {
    expect(() => readAllowedWebOrigin('not a url')).toThrow(/not a valid URL/);
    expect(() => readAllowedWebOrigin('ftp://localhost')).toThrow(
      /http or https/,
    );
    expect(() => readAllowedWebOrigin('http://user:secret@localhost')).toThrow(
      /credentials/,
    );
    expect(() => readAllowedWebOrigin('http://localhost:3000/app')).toThrow(
      /without a path/,
    );
    expect(() => readAllowedWebOrigin('http://localhost:3000?x=1')).toThrow(
      /query or hash/,
    );
  });
});

describe('webCorsOptions', () => {
  function allow(
    requestOrigin: string | undefined,
    configured: string | undefined = 'http://localhost:3000',
  ): boolean | undefined {
    let allowed: boolean | undefined;
    webCorsOptions(configured).origin(requestOrigin, (_error, allowOrigin) => {
      allowed = allowOrigin;
    });
    return allowed;
  }

  it('reflects only the configured web origin', () => {
    expect(allow('http://localhost:3000')).toBe(true);
    expect(allow('http://evil.example')).toBe(false);
    expect(allow(undefined)).toBe(false);
    expect(webCorsOptions(undefined).credentials).toBe(true);
    expect(webCorsOptions(undefined).methods).toContain('GET');
    expect(webCorsOptions(undefined).methods).toContain('PUT');
  });
});
