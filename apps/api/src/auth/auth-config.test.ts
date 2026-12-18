import { describe, expect, it } from 'vitest';
import {
  AuthConfigError,
  DEFAULT_LOGIN_MAX_ATTEMPTS,
  DEFAULT_LOGIN_WINDOW_SECONDS,
  DEFAULT_SESSION_TTL_SECONDS,
  readAuthOptions,
  readSessionSecret,
} from './auth-config.js';

const SECRET = 'test-only-session-secret-do-not-use-live';

describe('readSessionSecret', () => {
  it('returns a long enough secret and does not echo a short one', () => {
    expect(readSessionSecret({ SESSION_SECRET: `  ${SECRET}  ` })).toBe(SECRET);

    const short = 'too-short-to-sign-sessions';
    expect(short.length).toBeLessThan(32);
    try {
      readSessionSecret({ SESSION_SECRET: short });
      throw new Error('A short SESSION_SECRET should fail.');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(AuthConfigError);
      expect((error as Error).message).toMatch(/at least 32/);
      expect((error as Error).message).not.toContain(short);
    }
  });

  it('rejects a missing secret without inventing one', () => {
    expect(() => readSessionSecret({})).toThrow(/SESSION_SECRET is not set/);
    expect(() => readSessionSecret({ SESSION_SECRET: '   ' })).toThrow(
      /SESSION_SECRET is not set/,
    );
  });
});

describe('readAuthOptions', () => {
  it('uses the documented defaults', () => {
    expect(readAuthOptions({ NODE_ENV: 'development' })).toEqual({
      ttlSeconds: DEFAULT_SESSION_TTL_SECONDS,
      loginMaxAttempts: DEFAULT_LOGIN_MAX_ATTEMPTS,
      loginWindowMs: DEFAULT_LOGIN_WINDOW_SECONDS * 1000,
      cookieSecure: false,
    });
    expect(DEFAULT_SESSION_TTL_SECONDS).toBe(14 * 24 * 60 * 60);
    expect(DEFAULT_LOGIN_MAX_ATTEMPTS).toBe(5);
    expect(DEFAULT_LOGIN_WINDOW_SECONDS).toBe(15 * 60);
  });

  it('reads overrides and sets Secure in production', () => {
    expect(
      readAuthOptions({
        NODE_ENV: 'production',
        SESSION_TTL_SECONDS: '3600',
        LOGIN_MAX_ATTEMPTS: '3',
        LOGIN_WINDOW_SECONDS: '60',
      }),
    ).toMatchObject({
      ttlSeconds: 3600,
      loginMaxAttempts: 3,
      loginWindowMs: 60_000,
      cookieSecure: true,
    });
    expect(
      readAuthOptions({
        NODE_ENV: 'production',
        SESSION_COOKIE_SECURE: 'false',
      }).cookieSecure,
    ).toBe(false);
  });

  it('rejects a non-integer limit', () => {
    expect(() => readAuthOptions({ LOGIN_MAX_ATTEMPTS: 'many' })).toThrow(
      /LOGIN_MAX_ATTEMPTS/,
    );
  });
});
