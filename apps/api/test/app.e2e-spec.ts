import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { createHealthStatus } from '@vita/core';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { JobsService } from '../src/jobs/jobs.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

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
};

const jobsWithoutRedis = {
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
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaWithoutDatabase)
      .overrideProvider(JobsService)
      .useValue(jobsWithoutRedis)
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
});
