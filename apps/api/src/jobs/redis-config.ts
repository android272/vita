const REDIS_SCHEME = /^rediss?:\/\//i;
const MIN_PORT = 1;
const MAX_PORT = 65535;

export const REDIS_CONNECT_TIMEOUT_MS = 2_000;

export class RedisConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RedisConfigError';
  }
}

export interface RedisConnectionSettings {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: true;
}

export function readRedisConnection(
  env: NodeJS.ProcessEnv = process.env,
): RedisConnectionSettings {
  const value = env.REDIS_URL;
  if (value === undefined || value.trim() === '') {
    throw new RedisConfigError(
      'REDIS_URL is not set. Set it to a Redis connection string before starting the API.',
    );
  }

  const connectionString = value.trim();
  if (!REDIS_SCHEME.test(connectionString)) {
    throw new RedisConfigError(
      'REDIS_URL must be a Redis connection string starting with redis:// or rediss://.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new RedisConfigError(
      'REDIS_URL is not a valid Redis connection string.',
    );
  }

  if (parsed.search !== '' || parsed.hash !== '') {
    throw new RedisConfigError(
      'REDIS_URL must not include a query string or fragment. Put the password in the URL userinfo.',
    );
  }

  const host = stripIpBrackets(parsed.hostname);
  if (host === '') {
    throw new RedisConfigError('REDIS_URL must include a hostname.');
  }

  const port = parsed.port === '' ? 6379 : Number(parsed.port);
  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new RedisConfigError(
      `REDIS_URL port must be an integer from ${MIN_PORT} to ${MAX_PORT}.`,
    );
  }

  const username = decodeUserInfo(parsed.username);
  const password = decodeUserInfo(parsed.password);
  const db = readDatabaseIndex(parsed.pathname);

  return {
    host,
    port,
    ...(username === undefined ? {} : { username }),
    ...(password === undefined ? {} : { password }),
    ...(db === undefined ? {} : { db }),
    ...(parsed.protocol === 'rediss:' ? { tls: true as const } : {}),
  };
}

function stripIpBrackets(hostname: string): string {
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

function decodeUserInfo(value: string): string | undefined {
  if (value === '') {
    return undefined;
  }

  try {
    return decodeURIComponent(value);
  } catch {
    throw new RedisConfigError(
      'REDIS_URL has invalid percent-encoding in the userinfo.',
    );
  }
}

function readDatabaseIndex(pathname: string): number | undefined {
  if (pathname === '' || pathname === '/') {
    return undefined;
  }

  const segment = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  if (!/^[0-9]+$/.test(segment)) {
    throw new RedisConfigError(
      'REDIS_URL database index must be a non-negative integer.',
    );
  }

  return Number(segment);
}
