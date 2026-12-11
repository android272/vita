import { Test, type TestingModule } from '@nestjs/testing';
import { createApiHealthReport } from '@vita/core';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { PrismaService } from './prisma/prisma.service.js';

describe('HealthController', () => {
  const created: PrismaService[] = [];

  afterEach(async () => {
    await Promise.all(created.splice(0).map((prisma) => prisma.$disconnect()));
  });

  it('returns 200 when the database answers', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    };
    const { app, moduleRef } = await createApp(prisma);
    try {
      const response = await request(app.getHttpServer()).get('/health');

      expect(response.status).toBe(200);
      expect(response.body).toEqual(createApiHealthReport({ status: 'ok' }));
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
        expect(response.body.checks).toEqual({ api: 'ok', database: 'error' });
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
});

describe('HealthService', () => {
  it('returns a database error report instead of throwing', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('connect ECONNREFUSED')),
    } as unknown as PrismaService;
    const service = new HealthService(prisma);

    await expect(service.getReport()).resolves.toMatchObject({
      status: 'error',
      checks: { api: 'ok', database: 'error' },
      error: 'Database is unreachable: connect ECONNREFUSED',
    });
  });
});

async function createApp(prisma: object): Promise<{
  app: ReturnType<TestingModule['createNestApplication']>;
  moduleRef: TestingModule;
}> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [HealthService, { provide: PrismaService, useValue: prisma }],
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
