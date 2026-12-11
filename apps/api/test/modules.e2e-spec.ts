import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { InstanceModuleRepository } from '../src/registry/instance-module.repository.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../src/registry/load-modules.js';
import { ModuleRegistryService } from '../src/registry/module-registry.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the module registry database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the module registry database tests. The API boots the job runner with the registry.',
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('module registry database', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let moduleRef: TestingModule;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    await prisma.instanceModule.deleteMany();

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await prisma.instanceModule.deleteMany();
      await prisma.$disconnect();
    }
  });

  it('lists the sample module and enables core kitchen modules', async () => {
    const response = await request(app.getHttpServer()).get('/modules');

    expect(response.status).toBe(200);
    const modules = response.body as Array<{ id: string; enabled: boolean }>;
    expect(modules.map((module) => module.id)).toEqual([
      'food-log',
      'meal-planning',
      'pantry',
      'recipes',
      'sample',
      'shopping',
    ]);
    expect(modules.find((module) => module.id === 'recipes')?.enabled).toBe(
      true,
    );
    expect(modules.find((module) => module.id === 'sample')?.enabled).toBe(
      false,
    );
  });

  it('makes a disabled module route unavailable and restores it', async () => {
    const server = app.getHttpServer();

    const disabled = await request(server).get('/sample');
    expect(disabled.status).toBe(404);
    expect(disabled.body.message).toBe('Module sample is disabled.');

    const enable = await request(server)
      .patch('/modules/sample')
      .send({ enabled: true });
    expect(enable.status).toBe(200);
    expect(enable.body.enabled).toBe(true);

    const open = await request(server).get('/sample');
    expect(open.status).toBe(200);
    expect(open.body).toEqual({ moduleId: 'sample', status: 'ok' });

    const disable = await request(server)
      .patch('/modules/sample')
      .send({ enabled: false });
    expect(disable.status).toBe(200);

    const closed = await request(server).get('/sample');
    expect(closed.status).toBe(404);
    expect(closed.body.message).toBe('Module sample is disabled.');
  });

  it('persists enabled state in PostgreSQL', async () => {
    const server = app.getHttpServer();
    const disable = await request(server)
      .patch('/modules/recipes')
      .send({ enabled: false });
    expect(disable.status).toBe(200);

    try {
      const row = await prisma.instanceModule.findUnique({
        where: { moduleId: 'recipes' },
      });
      expect(row).not.toBeNull();
      expect(row?.enabled).toBe(false);
      expect(row?.id).toMatch(UUID);
      expect(row?.createdAt).toBeInstanceOf(Date);
      expect(row?.updatedAt).toBeInstanceOf(Date);

      const registry = new ModuleRegistryService(
        new InstanceModuleRepository(prisma),
      );
      await registry.load(
        loadMonorepoModules(repoRootFromModule(import.meta.url)),
      );
      const modules = await registry.list();
      expect(modules.find((module) => module.id === 'recipes')?.enabled).toBe(
        false,
      );
      expect(modules.find((module) => module.id === 'sample')?.enabled).toBe(
        false,
      );
    } finally {
      const restore = await request(server)
        .patch('/modules/recipes')
        .send({ enabled: true });
      expect(restore.status).toBe(200);
    }
  });
});
