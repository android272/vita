import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthGuard } from '../auth/auth.guard.js';
import { AdminGuard } from '../registry/admin.guard.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import { MemoryInstanceModuleStore } from '../registry/memory-instance-module.store.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import { UnitSystemController } from './unit-system.controller.js';
import { UnitSystemService } from './unit-system.service.js';

class MemorySettings {
  readonly rows = new Map<string, unknown>();

  async findByKey(key: string): Promise<{ value: unknown } | null> {
    if (!this.rows.has(key)) {
      return null;
    }
    return { value: this.rows.get(key) };
  }

  async set(key: string, value: string): Promise<unknown> {
    this.rows.set(key, value);
    return { key, value };
  }

  async setMany(
    entries: readonly { key: string; value: string }[],
  ): Promise<void> {
    for (const entry of entries) {
      await this.set(entry.key, entry.value);
    }
  }
}

describe('unit system HTTP routes', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    if (app !== undefined) {
      await app.close();
      app = undefined;
    }
  });

  it('lets a member read and an admin change the instance default', async () => {
    app = await createApp();
    const server = app.getHttpServer();

    const anonymous = await request(server).get('/settings/unit-system');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    const read = await request(server)
      .get('/settings/unit-system')
      .set('x-test-role', 'MEMBER');
    expect(read.status).toBe(200);
    expect(read.body.instanceDefault).toBe('METRIC');
    expect(
      read.body.modules.find(
        (module: { id: string }) => module.id === 'recipes',
      ),
    ).toMatchObject({ override: null, effective: 'METRIC' });

    const forbidden = await request(server)
      .patch('/settings/unit-system')
      .set('x-test-role', 'MEMBER')
      .send({ unitSystem: 'IMPERIAL' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.message).toBe('Admin role is required.');

    const updated = await request(server)
      .patch('/settings/unit-system')
      .set('x-test-role', 'ADMIN')
      .send({ unitSystem: 'IMPERIAL' });
    expect(updated.status).toBe(200);
    expect(updated.body.instanceDefault).toBe('IMPERIAL');

    const invalid = await request(server)
      .patch('/settings/unit-system')
      .set('x-test-role', 'ADMIN')
      .send({ unitSystem: 'imperial' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe(
      'Unit system must be IMPERIAL or METRIC.',
    );

    const cleared = await request(server)
      .patch('/settings/unit-system')
      .set('x-test-role', 'ADMIN')
      .send({ unitSystem: null });
    expect(cleared.status).toBe(400);
    expect(cleared.body.message).toMatch(/IMPERIAL or METRIC/);
  });

  it('sets and clears a module override', async () => {
    app = await createApp();
    const server = app.getHttpServer();

    const set = await request(server)
      .patch('/settings/unit-system/modules/recipes')
      .set('x-test-role', 'ADMIN')
      .send({ unitSystem: 'IMPERIAL' });
    expect(set.status).toBe(200);
    expect(set.body).toEqual({
      id: 'recipes',
      override: 'IMPERIAL',
      instanceDefault: 'METRIC',
      effective: 'IMPERIAL',
      defaults: { volume: 'METRIC', weight: 'METRIC', length: 'METRIC' },
      overrides: {
        volume: 'IMPERIAL',
        weight: 'IMPERIAL',
        length: 'IMPERIAL',
      },
      effectiveSystems: {
        volume: 'IMPERIAL',
        weight: 'IMPERIAL',
        length: 'IMPERIAL',
      },
    });

    const read = await request(server)
      .get('/settings/unit-system/modules/recipes')
      .set('x-test-role', 'MEMBER');
    expect(read.status).toBe(200);
    expect(read.body.effective).toBe('IMPERIAL');

    const clear = await request(server)
      .patch('/settings/unit-system/modules/recipes')
      .set('x-test-role', 'ADMIN')
      .send({ unitSystem: null });
    expect(clear.status).toBe(200);
    expect(clear.body.override).toBeNull();
    expect(clear.body.effective).toBe('METRIC');

    const unknown = await request(server)
      .patch('/settings/unit-system/modules/notes')
      .set('x-test-role', 'ADMIN')
      .send({ unitSystem: 'METRIC' });
    expect(unknown.status).toBe(404);
    expect(unknown.body.message).toBe('Module notes is not registered.');

    const badId = await request(server)
      .get('/settings/unit-system/modules/Recipes')
      .set('x-test-role', 'MEMBER');
    expect(badId.status).toBe(400);

    const badOverride = await request(server)
      .patch('/settings/unit-system/modules/pantry')
      .set('x-test-role', 'ADMIN')
      .send({ unitSystem: 'metric' });
    expect(badOverride.status).toBe(400);
    expect(badOverride.body.message).toBe(
      'Unit system must be IMPERIAL, METRIC, or null.',
    );
  });

  it('updates one dimension and clears that override', async () => {
    app = await createApp();
    const server = app.getHttpServer();

    const hybrid = await request(server)
      .patch('/settings/unit-system')
      .set('x-test-role', 'ADMIN')
      .send({
        unitSystem: 'IMPERIAL',
        weightUnitSystem: 'METRIC',
      });
    expect(hybrid.status).toBe(200);
    expect(hybrid.body.defaults).toEqual({
      volume: 'IMPERIAL',
      weight: 'METRIC',
      length: 'IMPERIAL',
    });
    expect(hybrid.body.instanceDefault).toBe('IMPERIAL');

    const invalid = await request(server)
      .patch('/settings/unit-system')
      .set('x-test-role', 'ADMIN')
      .send({ lengthUnitSystem: 'inches' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe(
      'Unit system must be IMPERIAL or METRIC.',
    );

    const override = await request(server)
      .patch('/settings/unit-system/modules/recipes')
      .set('x-test-role', 'ADMIN')
      .send({ volumeUnitSystem: 'METRIC', lengthUnitSystem: 'METRIC' });
    expect(override.status).toBe(200);
    expect(override.body.overrides).toEqual({
      volume: 'METRIC',
      weight: null,
      length: 'METRIC',
    });
    expect(override.body.override).toBeNull();
    expect(override.body.effectiveSystems).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });

    const cleared = await request(server)
      .patch('/settings/unit-system/modules/recipes')
      .set('x-test-role', 'ADMIN')
      .send({ volumeUnitSystem: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.overrides.volume).toBeNull();
    expect(cleared.body.effectiveSystems.volume).toBe('IMPERIAL');
    expect(cleared.body.effectiveSystems.length).toBe('METRIC');
  });
});

async function createApp(): Promise<INestApplication> {
  const store = new MemoryInstanceModuleStore();
  const registry = new ModuleRegistryService(store);
  await registry.load(loadMonorepoModules(repoRootFromModule(import.meta.url)));
  const settings = new MemorySettings();

  const moduleRef: TestingModule = await Test.createTestingModule({
    controllers: [UnitSystemController],
    providers: [
      AdminGuard,
      AuthGuard,
      {
        provide: UnitSystemService,
        useValue: new UnitSystemService(settings, registry),
      },
    ],
  }).compile();

  const nestApp = moduleRef.createNestApplication();
  nestApp.use(
    (
      req: {
        user?: unknown;
        header: (name: string) => string | undefined;
      },
      _res: unknown,
      next: (error?: unknown) => void,
    ) => {
      const role = req.header('x-test-role');
      if (role === 'ADMIN' || role === 'MEMBER') {
        req.user = {
          id: 'user-1',
          email: null,
          username: 'ada',
          displayName: 'Ada',
          role,
          active: true,
          sessionId: 'session-1',
          activeHousehold: null,
          householdRole: null,
          memberships: [],
        };
      }
      next();
    },
  );
  await nestApp.init();
  return nestApp;
}
