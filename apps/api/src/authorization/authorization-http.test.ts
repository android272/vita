import {
  Controller,
  Get,
  type INestApplication,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuthenticatedUser } from '../auth/auth-user.js';
import { SampleController } from '../modules/sample/sample.controller.js';
import { AdminGuard } from '../registry/admin.guard.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import { MemoryInstanceModuleStore } from '../registry/memory-instance-module.store.js';
import { ModuleEnabledGuard } from '../registry/module-enabled.guard.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import { ModulesController } from '../registry/modules.controller.js';
import { RequireModule } from '../registry/require-module.js';
import { AuthorizationService } from './authorization.service.js';
import { readClientHouseholdId } from './client-household.js';
import type { HouseholdAccess } from './household-access.js';
import { RegistryModuleAccess } from './module-access.js';
import { OpenHouseholdPolicy } from './open-household-policy.js';
import {
  SHOPPING_ITEM_RESOURCE,
  type ShoppingItemVisibility,
} from './shopping-visibility.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const HOUSEHOLD_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_HOUSEHOLD_ID = '33333333-3333-4333-8333-333333333333';

describe('authorization HTTP integration', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    if (app !== undefined) {
      await app.close();
      app = undefined;
    }
  });

  it('keeps a disabled module at 404 before the permission check', async () => {
    const registry = await createRegistry();
    app = await createApp(registry);
    await registry.setEnabled('recipes', false);

    const response = await request(app.getHttpServer()).get('/kitchen-auth');

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      message: 'Module recipes is disabled.',
    });
  });

  it('requires a session once the module is enabled', async () => {
    const registry = await createRegistry();
    app = await createApp(registry);

    const anonymous = await request(app.getHttpServer()).get('/kitchen-auth');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    const allowed = await request(app.getHttpServer())
      .get('/kitchen-auth')
      .set('x-test-user', 'member');
    expect(allowed.status).toBe(200);
    expect(allowed.body).toEqual({ ok: true });
  });

  it('rejects a client household id and an undeclared permission', async () => {
    const registry = await createRegistry();
    app = await createApp(registry);
    const server = app.getHttpServer();

    const mismatch = await request(server)
      .get('/kitchen-auth')
      .query({ householdId: OTHER_HOUSEHOLD_ID })
      .set('x-test-user', 'member');
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );

    const outsider = await request(server)
      .get('/kitchen-auth')
      .set('x-test-user', 'outsider');
    expect(outsider.status).toBe(403);
    expect(outsider.body.message).toBe(
      'An active household membership is required.',
    );

    const undeclared = await request(server)
      .get('/kitchen-auth/undeclared')
      .set('x-test-user', 'member');
    expect(undeclared.status).toBe(403);
    expect(undeclared.body.message).toBe(
      'Permission recipes:admin is not declared by module recipes.',
    );
  });

  it('hides a shopping item the caller cannot see', async () => {
    const registry = await createRegistry();
    app = await createApp(registry);
    const server = app.getHttpServer();

    const hidden = await request(server)
      .get('/kitchen-shopping/hidden')
      .set('x-test-user', 'member');
    expect(hidden.status).toBe(404);
    expect(hidden.body.message).toBe('Shopping item was not found.');

    const visible = await request(server)
      .get('/kitchen-shopping/item-1')
      .set('x-test-user', 'member');
    expect(visible.status).toBe(200);
    expect(visible.body).toEqual({ ok: true });
  });

  it('leaves the sample route and admin guard on their existing status codes', async () => {
    const registry = await createRegistry();
    app = await createApp(registry);
    const server = app.getHttpServer();

    await registry.setEnabled('sample', true);
    const sample = await request(server).get('/sample');
    expect(sample.status).toBe(200);
    expect(sample.body).toEqual({ moduleId: 'sample', status: 'ok' });

    const anonymous = await request(server)
      .patch('/modules/sample')
      .send({ enabled: false });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.message).toBe('Authentication is required.');

    const member = await request(server)
      .patch('/modules/sample')
      .set('x-test-user', 'member')
      .send({ enabled: false });
    expect(member.status).toBe(403);
    expect(member.body.message).toBe('Admin role is required.');

    const admin = await request(server)
      .patch('/modules/sample')
      .set('x-test-user', 'admin')
      .send({ enabled: false });
    expect(admin.status).toBe(200);
    expect(admin.body).toMatchObject({ id: 'sample', enabled: false });
  });
});

@Controller('kitchen-auth')
@RequireModule('recipes')
class KitchenAuthController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get()
  async read(
    @Req() http: { user?: unknown },
    @Query() query: unknown,
  ): Promise<{ ok: true }> {
    await this.authorization.authorizeHandler(http, {
      moduleId: 'recipes',
      permission: 'recipes:read',
      ...clientHousehold(query),
    });
    return { ok: true };
  }

  @Get('undeclared')
  async undeclared(@Req() http: { user?: unknown }): Promise<{ ok: true }> {
    await this.authorization.authorizeHandler(http, {
      moduleId: 'recipes',
      permission: 'recipes:admin',
    });
    return { ok: true };
  }
}

@Controller('kitchen-shopping')
@RequireModule('shopping')
class KitchenShoppingController {
  constructor(private readonly authorization: AuthorizationService) {}

  @Get(':id')
  async item(
    @Req() http: { user?: unknown },
    @Param('id') id: string,
  ): Promise<{ ok: true }> {
    await this.authorization.authorizeHandler(http, {
      moduleId: 'shopping',
      permission: 'shopping:read',
      resource: { type: SHOPPING_ITEM_RESOURCE, id },
    });
    return { ok: true };
  }
}

function clientHousehold(query: unknown): { clientHouseholdId?: string } {
  const claim = readClientHouseholdId(query);
  return claim.supplied ? { clientHouseholdId: claim.householdId } : {};
}

async function createRegistry(): Promise<ModuleRegistryService> {
  const registry = new ModuleRegistryService(new MemoryInstanceModuleStore());
  await registry.load(loadMonorepoModules(repoRootFromModule(import.meta.url)));
  return registry;
}

async function createApp(
  registry: ModuleRegistryService,
): Promise<INestApplication> {
  const shopping: ShoppingItemVisibility = {
    canSee(query) {
      return Promise.resolve(query.itemId !== 'hidden');
    },
  };
  const members: HouseholdAccess = {
    async isActiveMember(userId, householdId) {
      return userId === USER_ID && householdId === HOUSEHOLD_ID;
    },
  };
  const authorization = new AuthorizationService(
    new RegistryModuleAccess(registry),
    members,
    new OpenHouseholdPolicy(shopping),
  );

  const moduleRef: TestingModule = await Test.createTestingModule({
    controllers: [
      KitchenAuthController,
      KitchenShoppingController,
      SampleController,
      ModulesController,
    ],
    providers: [
      { provide: ModuleRegistryService, useValue: registry },
      { provide: AuthorizationService, useValue: authorization },
      AdminGuard,
      { provide: APP_GUARD, useClass: ModuleEnabledGuard },
    ],
  }).compile();

  const nestApp = moduleRef.createNestApplication();
  nestApp.use(
    (
      req: { user?: unknown; headers: { 'x-test-user'?: string } },
      _res: unknown,
      next: (error?: unknown) => void,
    ) => {
      const kind = req.headers['x-test-user'];
      if (kind === 'member') {
        req.user = memberUser();
      } else if (kind === 'outsider') {
        req.user = {
          ...memberUser(),
          id: '44444444-4444-4444-8444-444444444444',
          activeHousehold: { id: OTHER_HOUSEHOLD_ID, name: 'Other' },
        };
      } else if (kind === 'admin') {
        req.user = { role: 'ADMIN' };
      }
      next();
    },
  );
  await nestApp.init();
  return nestApp;
}

function memberUser(): AuthenticatedUser {
  return {
    id: USER_ID,
    email: null,
    username: 'ada',
    displayName: 'Ada',
    role: 'MEMBER',
    active: true,
    sessionId: '55555555-5555-4555-8555-555555555555',
    activeHousehold: { id: HOUSEHOLD_ID, name: 'Kitchen' },
    householdRole: 'MEMBER',
    memberships: [],
  };
}
