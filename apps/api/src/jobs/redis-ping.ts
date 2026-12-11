import type { ConnectionOptions } from 'bullmq';
import { Redis, type RedisOptions } from 'ioredis';
import {
  REDIS_CONNECT_TIMEOUT_MS,
  type RedisConnectionSettings,
} from './redis-config.js';

export const REDIS_PING = Symbol('REDIS_PING');

export type RedisPing = () => Promise<void>;

export interface QueueConnectionOverrides {
  connectionName?: string;
  enableOfflineQueue?: boolean;
  maxRetriesPerRequest?: number | null;
}

export function toIoRedisOptions(
  settings: RedisConnectionSettings,
): RedisOptions {
  return {
    host: settings.host,
    port: settings.port,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
    ...(settings.username === undefined ? {} : { username: settings.username }),
    ...(settings.password === undefined ? {} : { password: settings.password }),
    ...(settings.db === undefined ? {} : { db: settings.db }),
    ...(settings.tls === undefined ? {} : { tls: {} }),
  };
}

export function toQueueConnection(
  settings: RedisConnectionSettings,
  overrides: QueueConnectionOverrides = {},
): ConnectionOptions {
  // A fresh object. Spreading ioredis's RedisOptions is not assignable to
  // BullMQ's connection union.
  const connection: ConnectionOptions = {
    host: settings.host,
    port: settings.port,
    connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
  };

  if (settings.username !== undefined) {
    connection.username = settings.username;
  }
  if (settings.password !== undefined) {
    connection.password = settings.password;
  }
  if (settings.db !== undefined) {
    connection.db = settings.db;
  }
  if (settings.tls !== undefined) {
    connection.tls = {};
  }
  if (overrides.connectionName !== undefined) {
    connection.connectionName = overrides.connectionName;
  }
  if (overrides.enableOfflineQueue !== undefined) {
    connection.enableOfflineQueue = overrides.enableOfflineQueue;
  }
  if (overrides.maxRetriesPerRequest !== undefined) {
    connection.maxRetriesPerRequest = overrides.maxRetriesPerRequest;
  }

  return connection;
}

export async function pingRedis(
  settings: RedisConnectionSettings,
): Promise<void> {
  const client = new Redis({
    ...toIoRedisOptions(settings),
    connectionName: 'vita-api-health',
    // One attempt. BullMQ's own clients reconnect; this probe must finish
    // so startup and GET /health can report a definite result.
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
    lazyConnect: true,
    enableOfflineQueue: false,
  });

  // ioredis emits `error` as well as rejecting connect(). The listener keeps
  // that event from crashing the process. The useful message is often on the
  // event; connect() can reject later with "Connection is closed."
  let connectionError: unknown;
  client.on('error', (error: unknown) => {
    connectionError ??= error;
  });

  try {
    await client.connect();
    const reply = await client.ping();
    if (reply !== 'PONG') {
      throw new Error(`Redis ping returned "${reply}" instead of PONG.`);
    }
  } catch (error: unknown) {
    throw preferredRedisError(connectionError, error);
  } finally {
    client.disconnect();
  }
}

function preferredRedisError(fromEvent: unknown, caught: unknown): unknown {
  if (isUsefulRedisError(fromEvent)) {
    return fromEvent;
  }
  return caught;
}

function isUsefulRedisError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.trim() !== '' &&
    error.message !== 'Connection is closed.'
  );
}
