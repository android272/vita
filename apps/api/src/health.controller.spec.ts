import { Test, type TestingModule } from '@nestjs/testing';
import { createApiHealthReport } from '@vita/core';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { RedisConfigError } from './jobs/redis-config.js';
import { REDIS_PING, type RedisPing } from './jobs/redis-ping.js';
import { PrismaService } from './prisma/prisma.service.js';

describe('HealthController', () => {
  const created: PrismaService[] = [];

  afterEach(async () => {
    await Promise.all(created.splice(0).map((prisma) => prisma.$disconnect()));
  });

  it('returns 200 when the database and Redis answer', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    const { app, moduleRef } = await createApp(prisma);
    try {
      const response = await request(app.getHttpServer()).get('/health');

      expect(response.status).toBe(200);
      expect(response.body).toEqual(
        createApiHealthReport({
          database: { status: 'ok' },
          redis: { status: 'ok' },
        }),
      );
    } finally {
      await app.close();
      await moduleRef.close();
    }
  });

  it('returns 503 when PostgreSQL is unreachable', async () => {
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://vita:vita@127.0.0.1:1/vita';
    const prisma = new PrismaService();
    created.push(prisma);

    try {
      const { app, moduleRef } = await createApp(prisma);
      try {
        const response = await request(app.getHttpServer()).get('/health');

        expect(response.status).toBe(503);
        expect(response.body.status).toBe('error');
        expect(response.body.checks).toEqual({
          api: 'ok',
          database: 'error',
          redis: 'ok',
        });
        expect(response.body.error).toEqual(
          expect.stringMatching(/Database is unreachable/),
        );
        expect(response.body.error).not.toMatch(/vita:vita@/);
      } finally {
        await app.close();
        await moduleRef.close();
      }
    } finally {
      restoreDatabaseUrl(previous);
    }
  });

  it('returns 503 when Redis is unreachable', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    const ping: RedisPing = () =>
      Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:6379'));
    const { app, moduleRef } = await createApp(prisma, ping);
    try {
      const response = await request(app.getHttpServer()).get('/health');

      expect(response.status).toBe(503);
      expect(response.body.checks).toEqual({
        api: 'ok',
        database: 'ok',
        redis: 'error',
      });
      expect(response.body.error).toBe(
        'Redis is unreachable: connect ECONNREFUSED 127.0.0.1:6379',
      );
    } finally {
      await app.close();
      await moduleRef.close();
    }
  });
});

describe('HealthService', () => {
  it('returns a database error report instead of throwing', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')),
    } as unknown as PrismaService;
    const service = new HealthService(prisma, async () => undefined);

    await expect(service.getReport()).resolves.toMatchObject({
      status: 'error',
      checks: { api: 'ok', database: 'error', redis: 'ok' },
      error: 'Database is unreachable: connect ECONNREFUSED',
    });
  });

  it('returns a Redis error report instead of throwing', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;
    const service = new HealthService(prisma, () =>
      Promise.reject(new Error('connect ECONNREFUSED')),
    );

    await expect(service.getReport()).resolves.toMatchObject({
      status: 'error',
      checks: { api: 'ok', database: 'ok', redis: 'error' },
      error: 'Redis is unreachable: connect ECONNREFUSED',
    });
  });

  it('reports a Redis configuration error without calling Redis unreachable', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;
    const service = new HealthService(prisma, () =>
      Promise.reject(
        new RedisConfigError(
          'REDIS_URL is not set. Set it to a Redis connection string before starting the API.',
        ),
      ),
    );

    await expect(service.getReport()).resolves.toMatchObject({
      status: 'error',
      checks: { api: 'ok', database: 'ok', redis: 'error' },
      error:
        'REDIS_URL is not set. Set it to a Redis connection string before starting the API.',
    });
  });
});

async function createApp(
  prisma: object,
  ping: RedisPing = async () => undefined,
): Promise<{
  app: ReturnType<TestingModule['createNestApplication']>;
  moduleRef: TestingModule;
}> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [
      HealthService,
      { provide: PrismaService, useValue: prisma },
      { provide: REDIS_PING, useValue: ping },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return { app, moduleRef };
}

function restoreDatabaseUrl(previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env.DATABASE_URL;
    return;
  }
  process.env.DATABASE_URL = previous;
}
