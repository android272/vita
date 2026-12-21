import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { SampleController } from '../modules/sample/sample.controller.js';
import { AdminGuard } from './admin.guard.js';
import { loadMonorepoModules, repoRootFromModule } from './load-modules.js';
import { MemoryInstanceModuleStore } from './memory-instance-module.store.js';
import { ModuleEnabledGuard } from './module-enabled.guard.js';
import { ModuleRegistryService } from './module-registry.service.js';
import { ModulesController } from './modules.controller.js';

interface ModuleBody {
  id: string;
  enabled: boolean;
  permissions: string[];
}

describe('module HTTP routes', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    if (app !== undefined) {
      await app.close();
      app = undefined;
    }
  });

  it('lists a registered sample module', async () => {
    app = await createApp();

    const response = await request(app.getHttpServer()).get('/modules');

    expect(response.status).toBe(200);
    const modules = response.body as ModuleBody[];
    expect(modules.map((module) => module.id)).toContain('sample');
    expect(modules.find((module) => module.id === 'sample')).toMatchObject({
      enabled: false,
      permissions: ['sample:read', 'sample:write'],
    });
    expect(modules.find((module) => module.id === 'recipes')?.enabled).toBe(
      true,
    );
  });

  it('hides a disabled module route and restores it when enabled', async () => {
    app = await createApp('ADMIN');
    const server = app.getHttpServer();

    const disabled = await request(server).get('/sample');
    expect(disabled.status).toBe(404);
    expect(disabled.body).toMatchObject({
      statusCode: 404,
      message: 'Module sample is disabled.',
    });

    const enable = await request(server)
      .patch('/modules/sample')
      .send({ enabled: true });
    expect(enable.status).toBe(200);
    expect(enable.body).toMatchObject({ id: 'sample', enabled: true });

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

    const listed = await request(server).get('/modules');
    expect(
      (listed.body as ModuleBody[]).find((module) => module.id === 'sample')
        ?.enabled,
    ).toBe(false);
  });

  it('does not enforce a module permission declaration', async () => {
    app = await createApp('ADMIN');
    const server = app.getHttpServer();

    await request(server).patch('/modules/sample').send({ enabled: true });
    const response = await request(server).get('/sample');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ moduleId: 'sample', status: 'ok' });
  });

  it('rejects a missing session, a member, and a malformed update', async () => {
    app = await createApp();
    const anonymous = await request(app.getHttpServer())
      .patch('/modules/sample')
      .send({ enabled: true });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    await app.close();
    app = await createApp('MEMBER');
    const forbidden = await request(app.getHttpServer())
      .patch('/modules/sample')
      .send({ enabled: true });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.message).toMatch(/Admin role is required/);

    await app.close();
    app = await createApp('ADMIN');
    const server = app.getHttpServer();

    const unknown = await request(server)
      .patch('/modules/notes')
      .send({ enabled: true });
    expect(unknown.status).toBe(404);
    expect(unknown.body.message).toBe('Module notes is not registered.');

    const badId = await request(server)
      .patch('/modules/Notes')
      .send({ enabled: true });
    expect(badId.status).toBe(400);

    const badBody = await request(server)
      .patch('/modules/sample')
      .send({ enabled: 'yes' });
    expect(badBody.status).toBe(400);
    expect(badBody.body.message).toMatch(/must be a boolean/);
  });
});

async function createApp(role?: string): Promise<INestApplication> {
  const store = new MemoryInstanceModuleStore();
  const registry = new ModuleRegistryService(store);
  await registry.load(loadMonorepoModules(repoRootFromModule(import.meta.url)));

  const moduleRef: TestingModule = await Test.createTestingModule({
    controllers: [ModulesController, SampleController],
    providers: [
      { provide: ModuleRegistryService, useValue: registry },
      AdminGuard,
      { provide: APP_GUARD, useClass: ModuleEnabledGuard },
    ],
  }).compile();

  const nestApp = moduleRef.createNestApplication();
  if (role !== undefined) {
    nestApp.use(
      (
        req: { user?: { role: string } },
        _res: unknown,
        next: (error?: unknown) => void,
      ) => {
        req.user = { role };
        next();
      },
    );
  }
  await nestApp.init();
  return nestApp;
}
