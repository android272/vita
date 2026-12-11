import { describe, expect, it } from 'vitest';
import { readRedisConnection } from './redis-config.js';
import {
  pingRedis,
  toIoRedisOptions,
  toQueueConnection,
} from './redis-ping.js';

const settings = {
  host: 'redis',
  port: 6379,
  username: 'vita',
  password: 'secret',
  db: 1,
  tls: true as const,
};

describe('toIoRedisOptions', () => {
  it('copies the parsed settings and leaves retries to the caller', () => {
    expect(toIoRedisOptions(settings)).toEqual({
      host: 'redis',
      port: 6379,
      connectTimeout: 2_000,
      username: 'vita',
      password: 'secret',
      db: 1,
      tls: {},
    });
  });
});

describe('toQueueConnection', () => {
  it('builds BullMQ connection options and applies queue overrides', () => {
    expect(
      toQueueConnection(settings, {
        connectionName: 'vita-api',
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      }),
    ).toEqual({
      host: 'redis',
      port: 6379,
      connectTimeout: 2_000,
      username: 'vita',
      password: 'secret',
      db: 1,
      tls: {},
      connectionName: 'vita-api',
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
    });
  });
});

describe('pingRedis', () => {
  it('rejects when Redis refuses the connection', async () => {
    const settings = readRedisConnection({
      REDIS_URL: 'redis://:secret@127.0.0.1:1',
    });

    await expect(pingRedis(settings)).rejects.toThrow(/ECONNREFUSED/);
  });
});
