export const MIN_SESSION_SECRET_LENGTH = 32;
export const DEFAULT_SESSION_TTL_SECONDS = 14 * 24 * 60 * 60;
export const DEFAULT_LOGIN_MAX_ATTEMPTS = 5;
export const DEFAULT_LOGIN_WINDOW_SECONDS = 15 * 60;

const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 366 * 24 * 60 * 60;

export const SESSION_SECRET = Symbol('SESSION_SECRET');
export const AUTH_OPTIONS = Symbol('AUTH_OPTIONS');

export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigError';
  }
}

export interface AuthOptions {
  ttlSeconds: number;
  loginMaxAttempts: number;
  loginWindowMs: number;
  cookieSecure: boolean;
}

/**
 * HMAC key for the session cookie.
 * The value is trimmed and must be at least 32 characters.
 * The error does not include the value.
 */
export function readSessionSecret(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const value = env.SESSION_SECRET;
  if (value === undefined || value.trim() === '') {
    throw new AuthConfigError(
      'SESSION_SECRET is not set. Set it to a random string of at least 32 characters before starting the API.',
    );
  }
  const secret = value.trim();
  if (secret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new AuthConfigError(
      `SESSION_SECRET must be at least ${MIN_SESSION_SECRET_LENGTH} characters.`,
    );
  }
  return secret;
}

export function readAuthOptions(
  env: NodeJS.ProcessEnv = process.env,
): AuthOptions {
  return {
    ttlSeconds: readBoundedInt(
      env.SESSION_TTL_SECONDS,
      DEFAULT_SESSION_TTL_SECONDS,
      'SESSION_TTL_SECONDS',
      MIN_TTL_SECONDS,
      MAX_TTL_SECONDS,
    ),
    loginMaxAttempts: readBoundedInt(
      env.LOGIN_MAX_ATTEMPTS,
      DEFAULT_LOGIN_MAX_ATTEMPTS,
      'LOGIN_MAX_ATTEMPTS',
      1,
      100,
    ),
    loginWindowMs:
      readBoundedInt(
        env.LOGIN_WINDOW_SECONDS,
        DEFAULT_LOGIN_WINDOW_SECONDS,
        'LOGIN_WINDOW_SECONDS',
        1,
        24 * 60 * 60,
      ) * 1000,
    cookieSecure: readCookieSecure(env),
  };
}

function readCookieSecure(env: NodeJS.ProcessEnv): boolean {
  const value = env.SESSION_COOKIE_SECURE;
  if (value === undefined || value.trim() === '') {
    return env.NODE_ENV === 'production';
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new AuthConfigError('SESSION_COOKIE_SECURE must be true or false.');
}

function readBoundedInt(
  value: string | undefined,
  fallback: number,
  name: string,
  min: number,
  max: number,
): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  if (!/^[0-9]+$/.test(value.trim())) {
    throw new AuthConfigError(
      `${name} must be an integer from ${min} to ${max}.`,
    );
  }
  const parsed = Number(value.trim());
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new AuthConfigError(
      `${name} must be an integer from ${min} to ${max}.`,
    );
  }
  return parsed;
}
