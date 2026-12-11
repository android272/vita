import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExampleProcessor } from './example.processor.js';
import { JobsService } from './jobs.service.js';
import { RedisConfigError } from './redis-config.js';

describe('JobsService startup', () => {
  const created: JobsService[] = [];
  const previousRedisUrl = process.env.REDIS_URL;

  afterEach(async () => {
    restoreRedisUrl(previousRedisUrl);
    vi.restoreAllMocks();
    await Promise.all(
      created.splice(0).map((service) => service.onModuleDestroy()),
    );
  });

  it('logs a clear error and stays up when Redis is unreachable', async () => {
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    process.env.REDIS_URL = 'redis://:super-secret@127.0.0.1:1';
    const service = new JobsService(new ExampleProcessor());
    created.push(service);

    await expect(service.onModuleInit()).resolves.toBeUndefined();

    const logged = errorSpy.mock.calls
      .map((call) => call[0])
      .filter((message): message is string => typeof message === 'string');
    expect(
      logged.some((message) =>
        message.startsWith('Redis is unreachable: connect ECONNREFUSED'),
      ),
    ).toBe(true);
    expect(logged.join('\n')).not.toContain('super-secret');
  });

  it('throws when REDIS_URL is missing instead of starting quietly', async () => {
    delete process.env.REDIS_URL;
    const service = new JobsService(new ExampleProcessor());
    created.push(service);

    await expect(service.onModuleInit()).rejects.toBeInstanceOf(
      RedisConfigError,
    );
    await expect(service.onModuleInit()).rejects.toThrow(
      /REDIS_URL is not set/,
    );
  });

  it('throws when REDIS_URL is not a Redis URL', async () => {
    process.env.REDIS_URL = 'postgresql://vita:secret@postgres:5432/vita';
    const service = new JobsService(new ExampleProcessor());
    created.push(service);

    await expect(service.onModuleInit()).rejects.toThrow(RedisConfigError);
    try {
      await service.onModuleInit();
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(RedisConfigError);
      expect(error instanceof Error ? error.message : '').not.toContain(
        'secret',
      );
      expect(error instanceof Error ? error.message : '').toMatch(
        /must be a Redis connection string/,
      );
    }
  });
});

function restoreRedisUrl(previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env.REDIS_URL;
    return;
  }
  process.env.REDIS_URL = previous;
}
