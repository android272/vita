import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { createApiHealthReport } from '@vita/core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  RecordNotFoundError,
  UserDataRecordRepository,
} from '../src/repository/user-data-record.repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the database tests. GET /health checks Redis as well as PostgreSQL.',
  );
}

describe('PostgreSQL', () => {
  let prisma: PrismaService;
  let repository: UserDataRecordRepository;
  const label = `convention-${crypto.randomUUID()}`;
  const createdById = crypto.randomUUID();

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    repository = new UserDataRecordRepository(prisma);
  });

  afterAll(async () => {
    if (prisma === undefined) {
      return;
    }
    await prisma.userDataRecord.deleteMany({ where: { label } });
    await prisma.$disconnect();
  });

  it('connects through PrismaService', async () => {
    const rows = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]?.ok)).toBe(1);
  });

  it('excludes a soft-deleted row from the repository helper', async () => {
    const active = await repository.create({
      label,
      createdById,
      metadata: { purpose: 'repository-helper-test' },
    });
    const removed = await repository.create({
      label,
      createdById,
    });

    await repository.softDelete(removed.id);

    const visible = await repository.findActiveByLabel(label);
    expect(visible.map((row) => row.id)).toEqual([active.id]);
    expect(visible[0]?.createdById).toBe(createdById);
    expect(visible[0]?.metadata).toEqual({ purpose: 'repository-helper-test' });

    await expect(repository.findActiveById(removed.id)).resolves.toBeNull();
    await expect(repository.softDelete(removed.id)).rejects.toBeInstanceOf(
      RecordNotFoundError,
    );

    const stored = await prisma.userDataRecord.findUnique({
      where: { id: removed.id },
    });
    expect(stored).not.toBeNull();
    expect(stored?.deletedAt).toBeInstanceOf(Date);
  });

  it('GET /health returns 200 when PostgreSQL is reachable', async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    await app.init();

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
    }
  });
});
