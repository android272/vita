import { describe, expect, it } from 'vitest';
import { RedisConfigError, readRedisConnection } from './redis-config.js';

describe('readRedisConnection', () => {
  it('parses the Compose Redis URL', () => {
    expect(readRedisConnection({ REDIS_URL: ' redis://redis:6379 ' })).toEqual({
      host: 'redis',
      port: 6379,
    });
  });

  it('defaults the port and accepts an uppercase scheme', () => {
    expect(readRedisConnection({ REDIS_URL: 'REDIS://localhost' })).toEqual({
      host: 'localhost',
      port: 6379,
    });
  });

  it('decodes userinfo and the database index', () => {
    expect(
      readRedisConnection({
        REDIS_URL: 'redis://vita:p%40ss@127.0.0.1:6380/2',
      }),
    ).toEqual({
      host: '127.0.0.1',
      port: 6380,
      username: 'vita',
      password: 'p@ss',
      db: 2,
    });
  });

  it('keeps a password when the username is empty', () => {
    expect(
      readRedisConnection({ REDIS_URL: 'redis://:secret@localhost/0' }),
    ).toEqual({
      host: 'localhost',
      port: 6379,
      password: 'secret',
      db: 0,
    });
  });

  it('marks TLS for rediss and reads an IPv6 host', () => {
    expect(readRedisConnection({ REDIS_URL: 'rediss://[::1]:6380' })).toEqual({
      host: '::1',
      port: 6380,
      tls: true,
    });
  });

  it('throws when REDIS_URL is missing', () => {
    expect(() => readRedisConnection({})).toThrow(RedisConfigError);
    expect(() => readRedisConnection({})).toThrow(/REDIS_URL is not set/);
    expect(() => readRedisConnection({ REDIS_URL: '   ' })).toThrow(
      /REDIS_URL is not set/,
    );
  });

  it('throws when the scheme is not Redis and hides the value', () => {
    const env = { REDIS_URL: 'mysql://user:secret@localhost/vita' };

    expect(() => readRedisConnection(env)).toThrow(RedisConfigError);
    expect(() => readRedisConnection(env)).toThrow(
      /must be a Redis connection string/,
    );
    expect(() => readRedisConnection(env)).not.toThrow(/secret/);
  });

  it('rejects query strings, fragments, a bad index, and an empty host', () => {
    expect(() =>
      readRedisConnection({ REDIS_URL: 'redis://localhost?password=secret' }),
    ).toThrow(/must not include a query string/);
    expect(() =>
      readRedisConnection({ REDIS_URL: 'redis://localhost#secret' }),
    ).toThrow(/must not include a query string/);
    expect(() =>
      readRedisConnection({ REDIS_URL: 'redis://localhost/vita' }),
    ).toThrow(/database index/);
    expect(() => readRedisConnection({ REDIS_URL: 'redis://' })).toThrow(
      /hostname/,
    );
  });

  it('rejects a port outside the TCP range', () => {
    expect(() =>
      readRedisConnection({ REDIS_URL: 'redis://localhost:0' }),
    ).toThrow(/port must be an integer/);
    expect(() =>
      readRedisConnection({ REDIS_URL: 'redis://localhost:99999' }),
    ).toThrow(/not a valid Redis connection string/);
  });

  it('rejects broken percent-encoding without echoing the userinfo', () => {
    expect(() =>
      readRedisConnection({ REDIS_URL: 'redis://user:%ZZ@localhost' }),
    ).toThrow(/invalid percent-encoding/);
    expect(() =>
      readRedisConnection({ REDIS_URL: 'redis://user:%ZZ@localhost' }),
    ).not.toThrow(/%ZZ/);
  });
});
