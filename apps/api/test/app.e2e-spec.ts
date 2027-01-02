import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { createHealthStatus } from '@vita/core';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { EventQueueService } from '../src/events/event-queue.service.js';
import { JobsService } from '../src/jobs/jobs.service.js';
import { ReferenceImportQueueService } from '../src/jobs/reference-import-queue.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const instanceModules = new Map<
  string,
  { moduleId: string; enabled: boolean }
>();

const instanceModuleDelegate = {
  async findMany(): Promise<Array<{ moduleId: string; enabled: boolean }>> {
    return [...instanceModules.values()].sort((left, right) =>
      left.moduleId.localeCompare(right.moduleId),
    );
  },
  async findUnique(args: {
    where: { moduleId: string };
  }): Promise<{ moduleId: string; enabled: boolean } | null> {
    return instanceModules.get(args.where.moduleId) ?? null;
  },
  async create(args: {
    data: { moduleId: string; enabled: boolean };
  }): Promise<{ moduleId: string; enabled: boolean }> {
    if (instanceModules.has(args.data.moduleId)) {
      const error = new Error('Unique constraint failed');
      error.name = 'PrismaClientKnownRequestError';
      throw Object.assign(error, { code: 'P2002' });
    }
    const row = {
      moduleId: args.data.moduleId,
      enabled: args.data.enabled,
    };
    instanceModules.set(row.moduleId, row);
    return row;
  },
  async update(args: {
    where: { moduleId: string };
    data: { enabled: boolean };
  }): Promise<{ moduleId: string; enabled: boolean }> {
    const existing = instanceModules.get(args.where.moduleId);
    if (existing === undefined) {
      const error = new Error('Record to update not found');
      error.name = 'PrismaClientKnownRequestError';
      throw Object.assign(error, { code: 'P2025' });
    }
    const row = {
      moduleId: existing.moduleId,
      enabled: args.data.enabled,
    };
    instanceModules.set(row.moduleId, row);
    return row;
  },
};

const prismaWithoutDatabase = {
  async $connect(): Promise<void> {
    return undefined;
  },
  async $disconnect(): Promise<void> {
    return undefined;
  },
  async onModuleInit(): Promise<void> {
    return undefined;
  },
  async onModuleDestroy(): Promise<void> {
    return undefined;
  },
  instanceModule: instanceModuleDelegate,
};

const jobsWithoutRedis = {
  async onModuleInit(): Promise<void> {
    return undefined;
  },
  async onModuleDestroy(): Promise<void> {
    return undefined;
  },
};

const usdaImportWithoutRedis = {
  async onModuleInit(): Promise<void> {
    return undefined;
  },
  async onModuleDestroy(): Promise<void> {
    return undefined;
  },
};

const eventsWithoutRedis = {
  async onModuleInit(): Promise<void> {
    return undefined;
  },
  async onModuleDestroy(): Promise<void> {
    return undefined;
  },
};

describe('AppController (e2e)', () => {
  let app: INestApplication | undefined;

  beforeEach(async () => {
    instanceModules.clear();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaWithoutDatabase)
      .overrideProvider(JobsService)
      .useValue(jobsWithoutRedis)
      .overrideProvider(EventQueueService)
      .useValue(eventsWithoutRedis)
      .overrideProvider(ReferenceImportQueueService)
      .useValue(usdaImportWithoutRedis)
      .compile();

    expect(moduleFixture.get(JobsService)).toBe(jobsWithoutRedis);

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    if (app === undefined) {
      return;
    }
    await app.close();
  });

  it('GET / returns the placeholder status', async () => {
    if (app === undefined) {
      throw new Error('Nest application failed to start');
    }

    const response = await request(app.getHttpServer()).get('/');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(createHealthStatus());
  });

  it('GET /modules lists registered modules without a database', async () => {
    if (app === undefined) {
      throw new Error('Nest application failed to start');
    }

    const response = await request(app.getHttpServer()).get('/modules');

    expect(response.status).toBe(200);
    const ids = (response.body as Array<{ id: string }>).map(
      (module) => module.id,
    );
    expect(ids).toContain('recipes');
    expect(ids).toContain('sample');
  });
});
