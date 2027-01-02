import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  moduleDisabledState,
  moduleHiddenState,
  moduleLockedState,
} from '../src/settings/module-state.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { UserModulePrivacyRepository } from '../src/settings/user-module-privacy.repository.js';
import { VOLUME_UNIT_SYSTEM_KEY } from '../src/units/unit-system-key.js';
import { deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the settings database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the settings database tests.',
  );
}

const STRONG = 'correct-horse-battery-staple';
const USERNAME_PREFIX = 'settings-';
const HOUSEHOLD_PREFIX = 'Settings ';

describe('four-tier settings and module privacy', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const previousLoginMax = process.env.LOGIN_MAX_ATTEMPTS;

  beforeAll(async () => {
    process.env.LOGIN_MAX_ATTEMPTS = '40';
    prisma = new PrismaService();
    await prisma.$connect();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(async () => {
    await resetAccounts(prisma);
    await clearDeclaredSettings(prisma);
    await prisma.instanceModule.update({
      where: { moduleId: 'shopping' },
      data: { enabled: true },
    });
    await prisma.instanceModule.update({
      where: { moduleId: 'recipes' },
      data: { enabled: true },
    });
  });

  afterAll(async () => {
    if (previousLoginMax === undefined) {
      delete process.env.LOGIN_MAX_ATTEMPTS;
    } else {
      process.env.LOGIN_MAX_ATTEMPTS = previousLoginMax;
    }
    if (prisma !== undefined) {
      await resetAccounts(prisma);
      await clearDeclaredSettings(prisma);
      await prisma.instanceModule.updateMany({
        where: { moduleId: { in: ['shopping', 'recipes'] } },
        data: { enabled: true },
      });
    }
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await prisma.$disconnect();
    }
  });

  it('resolves shopping.restockPantry from the default and lets an admin turn it off', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/setup')
      .send(setupBody('home'));
    expect(created.status).toBe(201);
    const adminId = created.body.user.id as string;
    const householdId = created.body.household.id as string;
    const adminCookie = await login(server, `${USERNAME_PREFIX}home`, STRONG);
    const member = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}member`,
        displayName: 'Member',
        role: 'MEMBER',
        password: STRONG,
      });
    expect(member.status).toBe(201);
    const memberId = member.body.user.id as string;
    const memberCookie = await login(
      server,
      `${USERNAME_PREFIX}member`,
      STRONG,
    );

    const anonymous = await request(server).get(
      '/settings/values/shopping.restockPantry',
    );
    expect(anonymous.status).toBe(401);

    const defaults = await request(server)
      .get('/settings/values/shopping.restockPantry')
      .set('Cookie', memberCookie);
    expect(defaults.status).toBe(200);
    expect(defaults.body).toEqual({
      key: 'shopping.restockPantry',
      value: true,
      source: 'default',
      declaredScope: 'household',
    });

    const forbidden = await request(server)
      .put('/settings/values/shopping.restockPantry')
      .set('Cookie', memberCookie)
      .send({ value: false });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.message).toBe('Admin role is required.');

    const mismatch = await request(server)
      .put('/settings/values/shopping.restockPantry')
      .set('Cookie', adminCookie)
      .send({
        value: false,
        householdId: '55555555-5555-4555-8555-555555555555',
      });
    expect(mismatch.status).toBe(403);
    expect(mismatch.body.message).toBe(
      'The household does not match the active household.',
    );

    const invalid = await request(server)
      .put('/settings/values/shopping.restockPantry')
      .set('Cookie', adminCookie)
      .send({ value: 'no' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe(
      'Setting shopping.restockPantry must be a boolean.',
    );

    const unitKey = await request(server)
      .put(`/settings/values/${VOLUME_UNIT_SYSTEM_KEY}`)
      .set('Cookie', adminCookie)
      .send({ value: 'IMPERIAL' });
    expect(unitKey.status).toBe(404);
    expect(unitKey.body.message).toMatch(/unit-system settings/);

    const turnedOff = await request(server)
      .put('/settings/values/shopping.restockPantry')
      .set('Cookie', adminCookie)
      .send({ value: false });
    expect(turnedOff.status).toBe(200);
    expect(turnedOff.body).toMatchObject({
      value: false,
      source: 'household',
    });

    await prisma.userSetting.create({
      data: {
        userId: adminId,
        householdId,
        key: 'shopping.restockPantry',
        value: true,
      },
    });
    const ignoredUser = await request(server)
      .get('/settings/values/shopping.restockPantry')
      .set('Cookie', adminCookie);
    expect(ignoredUser.body).toMatchObject({
      value: false,
      source: 'household',
    });

    const other = await prisma.household.create({
      data: { name: `${HOUSEHOLD_PREFIX}other` },
    });
    await prisma.householdMember.create({
      data: { userId: adminId, householdId: other.id, role: 'ADMIN' },
    });
    const settings = app.get(SettingsService);
    const otherHousehold = await settings.resolve('shopping.restockPantry', {
      userId: adminId,
      instanceRole: 'ADMIN',
      activeHouseholdId: other.id,
    });
    expect(otherHousehold).toMatchObject({ value: true, source: 'default' });

    await prisma.instanceModule.update({
      where: { moduleId: 'shopping' },
      data: { enabled: false },
    });
    const disabledWrite = await request(server)
      .put('/settings/values/shopping.restockPantry')
      .set('Cookie', adminCookie)
      .send({ value: true });
    expect(disabledWrite.status).toBe(404);
    expect(disabledWrite.body.message).toBe('Module shopping is disabled.');
    const kept = await prisma.householdSetting.findUnique({
      where: {
        householdId_key: { householdId, key: 'shopping.restockPantry' },
      },
    });
    expect(kept?.value).toBe(false);

    const privacy = app.get(UserModulePrivacyRepository);
    const locked = await privacy.setLocked(
      adminId,
      householdId,
      'recipes',
      true,
    );
    const hidden = await privacy.setHidden(
      adminId,
      householdId,
      'recipes',
      true,
    );
    expect(moduleLockedState(locked)).toMatchObject({
      kind: 'locked',
      userId: adminId,
      locked: true,
    });
    expect(moduleHiddenState(hidden)).toMatchObject({
      kind: 'hidden',
      userId: adminId,
      hidden: true,
    });
    expect(moduleLockedState(locked)).not.toHaveProperty('enabled');
    expect(moduleHiddenState(hidden)).not.toHaveProperty('enabled');

    const memberPrivacy = await privacy.read(memberId, householdId, 'recipes');
    expect(memberPrivacy).toEqual({
      userId: memberId,
      householdId,
      moduleId: 'recipes',
      locked: false,
      hidden: false,
    });
    const enabledRow = await prisma.instanceModule.findUnique({
      where: { moduleId: 'recipes' },
    });
    expect(
      moduleDisabledState('recipes', enabledRow?.enabled ?? false),
    ).toEqual({
      kind: 'disabled',
      moduleId: 'recipes',
      enabled: true,
    });

    await prisma.instanceModule.update({
      where: { moduleId: 'recipes' },
      data: { enabled: false },
    });
    const afterDisable = await privacy.read(adminId, householdId, 'recipes');
    expect(afterDisable.locked).toBe(true);
    expect(afterDisable.hidden).toBe(true);
    const memberAfter = await privacy.read(memberId, householdId, 'recipes');
    expect(memberAfter.locked).toBe(false);
    expect(memberAfter.hidden).toBe(false);
    const otherHouseholdPrivacy = await privacy.read(
      adminId,
      other.id,
      'recipes',
    );
    expect(otherHouseholdPrivacy.locked).toBe(false);
    expect(otherHouseholdPrivacy.hidden).toBe(false);
    expect(
      await prisma.userModulePrivacy.count({
        where: { householdId: other.id },
      }),
    ).toBe(0);
    expect(
      await prisma.userModulePrivacy.count({
        where: { userId: adminId, householdId },
      }),
    ).toBe(1);
  });

  it('resolves core.theme from user, module, household, instance, then the default', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/setup')
      .send(setupBody('theme'));
    expect(created.status).toBe(201);
    const adminCookie = await login(server, `${USERNAME_PREFIX}theme`, STRONG);
    const member = await request(server)
      .post('/users')
      .set('Cookie', adminCookie)
      .send({
        username: `${USERNAME_PREFIX}theme-member`,
        displayName: 'Theme member',
        role: 'MEMBER',
        password: STRONG,
      });
    expect(member.status).toBe(201);
    const memberCookie = await login(
      server,
      `${USERNAME_PREFIX}theme-member`,
      STRONG,
    );

    const initial = await request(server)
      .get('/settings/values/core.theme')
      .set('Cookie', adminCookie);
    expect(initial.body).toEqual({
      key: 'core.theme',
      value: 'system',
      source: 'default',
      declaredScope: 'user',
    });

    const instance = await request(server)
      .put('/settings/values/core.theme')
      .set('Cookie', adminCookie)
      .send({ value: 'dark', scope: 'instance' });
    expect(instance.status).toBe(200);
    expect(instance.body).toMatchObject({ value: 'dark', source: 'instance' });

    const household = await request(server)
      .put('/settings/values/core.theme')
      .set('Cookie', adminCookie)
      .send({ value: 'light', scope: 'household' });
    expect(household.body).toMatchObject({
      value: 'light',
      source: 'household',
    });

    const moduleTier = await request(server)
      .put('/settings/values/core.theme')
      .set('Cookie', adminCookie)
      .send({ value: 'system', scope: 'module' });
    expect(moduleTier.body).toMatchObject({
      value: 'system',
      source: 'module',
    });

    const memberInstance = await request(server)
      .put('/settings/values/core.theme')
      .set('Cookie', memberCookie)
      .send({ value: 'dark', scope: 'instance' });
    expect(memberInstance.status).toBe(403);

    const memberTheme = await request(server)
      .put('/settings/values/core.theme')
      .set('Cookie', memberCookie)
      .send({ value: 'dark' });
    expect(memberTheme.status).toBe(200);
    expect(memberTheme.body).toMatchObject({ value: 'dark', source: 'user' });

    const adminStill = await request(server)
      .get('/settings/values/core.theme')
      .set('Cookie', adminCookie);
    expect(adminStill.body).toMatchObject({
      value: 'system',
      source: 'module',
    });

    const cleared = await request(server)
      .delete('/settings/values/core.theme')
      .query({ scope: 'module' })
      .set('Cookie', adminCookie);
    expect(cleared.status).toBe(200);
    expect(cleared.body).toMatchObject({ value: 'light', source: 'household' });

    const unknown = await request(server)
      .get('/settings/values/shopping.notASetting')
      .set('Cookie', adminCookie);
    expect(unknown.status).toBe(404);
  });
});

function setupBody(name: string): {
  username: string;
  displayName: string;
  householdName: string;
  password: string;
} {
  return {
    username: `${USERNAME_PREFIX}${name}`,
    displayName: name,
    householdName: `${HOUSEHOLD_PREFIX}${name}`,
    password: STRONG,
  };
}

async function login(
  server: Parameters<typeof request>[0],
  identifier: string,
  password: string,
): Promise<string> {
  const response = await request(server)
    .post('/auth/login')
    .send({ identifier, password });
  expect(response.status).toBe(200);
  return sessionCookie(response.headers['set-cookie']);
}

function sessionCookie(setCookie: string | string[] | undefined): string {
  const headers = Array.isArray(setCookie)
    ? setCookie
    : setCookie === undefined
      ? []
      : [setCookie];
  const match = headers.find((value) =>
    value.startsWith(`${SESSION_COOKIE_NAME}=`),
  );
  const pair = match?.split(';')[0];
  if (pair === undefined || pair === '') {
    throw new Error('Login did not set a session cookie.');
  }
  return pair;
}

async function clearDeclaredSettings(prisma: PrismaService): Promise<void> {
  await prisma.userModulePrivacy.deleteMany();
  await prisma.userSetting.deleteMany();
  await prisma.householdSetting.deleteMany();
  await prisma.moduleSetting.deleteMany();
  await prisma.instanceSetting.deleteMany({ where: { key: 'core.theme' } });
}

async function resetAccounts(prisma: PrismaService): Promise<void> {
  await clearDeclaredSettings(prisma);
  const users = await prisma.user.findMany({
    where: {
      OR: [{ role: 'ADMIN' }, { username: { startsWith: USERNAME_PREFIX } }],
    },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);
  await prisma.session.deleteMany();
  await deleteCatalogFoods(prisma);
  await prisma.householdMember.deleteMany();
  await prisma.household.deleteMany();
  if (ids.length > 0) {
    await prisma.userDataRecord.deleteMany({
      where: { createdById: { in: ids } },
    });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
}
