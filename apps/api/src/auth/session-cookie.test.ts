import { describe, expect, it } from 'vitest';
import {
  isSessionlessPath,
  readCookie,
  readSessionCookie,
  SESSION_COOKIE_NAME,
  sessionClearCookieOptions,
  sessionCookieOptions,
} from './session-cookie.js';

describe('session cookies', () => {
  it('is httpOnly and SameSite=Lax, and Secure only when asked', () => {
    const options = sessionCookieOptions({ secure: false, ttlSeconds: 3600 });
    expect(options).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: 3_600_000,
    });
    expect(sessionCookieOptions({ secure: true, ttlSeconds: 60 }).secure).toBe(
      true,
    );
    expect(sessionClearCookieOptions(true)).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
    });
    expect(SESSION_COOKIE_NAME).toBe('vita_session');
  });

  it('reads the session cookie and ignores a broken encoding', () => {
    expect(
      readSessionCookie('other=1; vita_session=abc.def; theme=light'),
    ).toBe('abc.def');
    expect(readCookie('vita_session=%zz', SESSION_COOKIE_NAME)).toBeUndefined();
    expect(readSessionCookie(undefined)).toBeUndefined();
  });

  it('leaves liveness and health off the session lookup', () => {
    expect(isSessionlessPath('/')).toBe(true);
    expect(isSessionlessPath('/health')).toBe(true);
    expect(isSessionlessPath('/auth/me')).toBe(false);
  });
});
