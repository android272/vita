import type { CookieOptions } from 'express';

export const SESSION_COOKIE_NAME = 'vita_session';

export function sessionCookieOptions(input: {
  secure: boolean;
  ttlSeconds: number;
}): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: input.secure,
    path: '/',
    maxAge: input.ttlSeconds * 1000,
  };
}

export function sessionClearCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
  };
}

export function readSessionCookie(
  header: string | undefined,
): string | undefined {
  return readCookie(header, SESSION_COOKIE_NAME);
}

export function readCookie(
  header: string | undefined,
  name: string,
): string | undefined {
  if (header === undefined || header.trim() === '') {
    return undefined;
  }
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    if (trimmed.slice(0, separator) !== name) {
      continue;
    }
    const raw = trimmed.slice(separator + 1);
    try {
      return decodeURIComponent(raw);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Liveness and health stay independent of the session table. */
export function isSessionlessPath(path: string): boolean {
  return path === '/' || path === '/health';
}
