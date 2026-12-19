import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { UNIT_SYSTEM_SETTING_KEY } from '../src/units/unit-system-key.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the unit system database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the unit system database tests.',
  );
}

const STRONG = 'correct-horse-battery-staple';
const EMAIL_SUFFIX = '@unit-system-test.example';
const USERNAME_PREFIX = 'units-';
const HOUSEHOLD_PREFIX = 'Units ';

describe('unit system settings', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let previousHouseholds: string[] = [];
  let previousUnitSystem: unknown = undefined;
  let previousModuleSystems: { moduleId: string; unitSystem: string | null }[] =
    [];
  const previousLoginMax = process.env.LOGIN_MAX_ATTEMPTS;

  beforeAll(async () => {
    process.env.LOGIN_MAX_ATTEMPTS = '30';
    prisma = new PrismaService();
    await prisma.$connect();
    const existing = await prisma.household.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    previousHouseholds = existing.map((household) => household.name);
    const setting = await prisma.instanceSetting.findUnique({
      where: { key: UNIT_SYSTEM_SETTING_KEY },
    });
    previousUnitSystem = setting === null ? undefined : setting.value;
    previousModuleSystems = await prisma.instanceModule.findMany({
      select: { moduleId: true, unitSystem: true },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(async () => {
    await resetAccounts(prisma);
    await prisma.instanceSetting.deleteMany({
      where: { key: UNIT_SYSTEM_SETTING_KEY },
    });
    await prisma.instanceModule.updateMany({ data: { unitSystem: null } });
  });

  afterAll(async () => {
    if (previousLoginMax === undefined) {
      delete process.env.LOGIN_MAX_ATTEMPTS;
    } else {
      process.env.LOGIN_MAX_ATTEMPTS = previousLoginMax;
    }
    if (prisma !== undefined) {
      await resetAccounts(prisma);
      await prisma.instanceSetting.deleteMany({
        where: { key: UNIT_SYSTEM_SETTING_KEY },
      });
      if (previousUnitSystem !== undefined) {
        await prisma.instanceSetting.create({
          data: {
            key: UNIT_SYSTEM_SETTING_KEY,
            value: previousUnitSystem as never,
          },
        });
      }
      for (const row of previousModuleSystems) {
        await prisma.instanceModule.updateMany({
          where: { moduleId: row.moduleId },
          data: { unitSystem: row.unitSystem as never },
        });
      }
      for (const name of previousHouseholds) {
        await prisma.household.create({ data: { name } });
      }
    }
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await prisma.$disconnect();
    }
  });

  it('stores a guessed unit system, and an explicit value wins', async () => {
    const server = app.getHttpServer();
    const cases = [
      { locale: 'en-US', expected: 'IMPERIAL' },
      { locale: 'US', expected: 'IMPERIAL' },
      { locale: 'en_LR', expected: 'IMPERIAL' },
      { locale: 'LR', expected: 'IMPERIAL' },
      { locale: 'my-MM', expected: 'IMPERIAL' },
      { locale: 'MM', expected: 'IMPERIAL' },
      { locale: 'fr-FR', expected: 'METRIC' },
      { locale: 'en-GB', expected: 'METRIC' },
      { locale: 'not a locale', expected: 'METRIC' },
    ];

    for (const [index, item] of cases.entries()) {
      await resetAccounts(prisma);
      await prisma.instanceSetting.deleteMany({
        where: { key: UNIT_SYSTEM_SETTING_KEY },
      });
      const created = await request(server)
        .post('/setup')
        .send({
          username: `${USERNAME_PREFIX}guess${index}`,
          displayName: 'Ada',
          householdName: `${HOUSEHOLD_PREFIX}Home`,
          password: STRONG,
          locale: item.locale,
        });
      expect(created.status, item.locale).toBe(201);
      const stored = await prisma.instanceSetting.findUnique({
        where: { key: UNIT_SYSTEM_SETTING_KEY },
      });
      expect(stored?.value, item.locale).toBe(item.expected);
    }

    await resetAccounts(prisma);
    await prisma.instanceSetting.deleteMany({
      where: { key: UNIT_SYSTEM_SETTING_KEY },
    });
    const missing = await request(server)
      .post('/setup')
      .send(setupBody('missing'));
    expect(missing.status).toBe(201);
    const missingStored = await prisma.instanceSetting.findUnique({
      where: { key: UNIT_SYSTEM_SETTING_KEY },
    });
    expect(missingStored?.value).toBe('METRIC');

    await resetAccounts(prisma);
    const explicit = await request(server)
      .post('/setup')
      .send({
        ...setupBody('explicit'),
        locale: 'fr-FR',
        unitSystem: 'IMPERIAL',
      });
    expect(explicit.status).toBe(201);
    const explicitStored = await prisma.instanceSetting.findUnique({
      where: { key: UNIT_SYSTEM_SETTING_KEY },
    });
    expect(explicitStored?.value).toBe('IMPERIAL');

    await resetAccounts(prisma);
    await prisma.instanceSetting.deleteMany({
      where: { key: UNIT_SYSTEM_SETTING_KEY },
    });
    const invalid = await request(server)
      .post('/setup')
      .send({ ...setupBody('invalid'), unitSystem: 'imperial' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe(
      'Unit system must be IMPERIAL or METRIC.',
    );
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(0);
    expect(
      await prisma.instanceSetting.findUnique({
        where: { key: UNIT_SYSTEM_SETTING_KEY },
      }),
    ).toBeNull();
  });

  it('lets an admin change the default and set or clear a module override', async () => {
    const server = app.getHttpServer();
    const created = await request(server)
      .post('/setup')
      .send({ ...setupBody('admin'), locale: 'en-GB' });
    expect(created.status).toBe(201);

    const adminCookie = await login(server, `${USERNAME_PREFIX}admin`, STRONG);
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
    const memberCookie = await login(
      server,
      `${USERNAME_PREFIX}member`,
      STRONG,
    );

    const anonymous = await request(server).get('/settings/unit-system');
    expect(anonymous.status).toBe(401);

    const read = await request(server)
      .get('/settings/unit-system')
      .set('Cookie', memberCookie);
    expect(read.status).toBe(200);
    expect(read.body.instanceDefault).toBe('METRIC');

    const forbidden = await request(server)
      .patch('/settings/unit-system')
      .set('Cookie', memberCookie)
      .send({ unitSystem: 'IMPERIAL' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.message).toBe('Admin role is required.');

    const invalid = await request(server)
      .patch('/settings/unit-system')
      .set('Cookie', adminCookie)
      .send({ unitSystem: 'imperial' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe(
      'Unit system must be IMPERIAL or METRIC.',
    );

    const updated = await request(server)
      .patch('/settings/unit-system')
      .set('Cookie', adminCookie)
      .send({ unitSystem: 'IMPERIAL' });
    expect(updated.status).toBe(200);
    expect(updated.body.instanceDefault).toBe('IMPERIAL');
    const stored = await prisma.instanceSetting.findUnique({
      where: { key: UNIT_SYSTEM_SETTING_KEY },
    });
    expect(stored?.value).toBe('IMPERIAL');

    const override = await request(server)
      .patch('/settings/unit-system/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ unitSystem: 'METRIC' });
    expect(override.status).toBe(200);
    expect(override.body).toMatchObject({
      id: 'recipes',
      override: 'METRIC',
      instanceDefault: 'IMPERIAL',
      effective: 'METRIC',
    });
    const row = await prisma.instanceModule.findUnique({
      where: { moduleId: 'recipes' },
    });
    expect(row?.unitSystem).toBe('METRIC');
    expect(row?.enabled).toBe(true);

    const memberRead = await request(server)
      .get('/settings/unit-system/modules/recipes')
      .set('Cookie', memberCookie);
    expect(memberRead.status).toBe(200);
    expect(memberRead.body.effective).toBe('METRIC');

    const memberClear = await request(server)
      .patch('/settings/unit-system/modules/recipes')
      .set('Cookie', memberCookie)
      .send({ unitSystem: null });
    expect(memberClear.status).toBe(403);

    const badOverride = await request(server)
      .patch('/settings/unit-system/modules/pantry')
      .set('Cookie', adminCookie)
      .send({ unitSystem: 'metric' });
    expect(badOverride.status).toBe(400);
    expect(badOverride.body.message).toBe(
      'Unit system must be IMPERIAL, METRIC, or null.',
    );

    const cleared = await request(server)
      .patch('/settings/unit-system/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ unitSystem: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.override).toBeNull();
    expect(cleared.body.effective).toBe('IMPERIAL');
    const clearedRow = await prisma.instanceModule.findUnique({
      where: { moduleId: 'recipes' },
    });
    expect(clearedRow?.unitSystem).toBeNull();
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

async function resetAccounts(prisma: PrismaService): Promise<void> {
  const owned = await prisma.user.findMany({
    where: {
      OR: [
        { role: 'ADMIN' },
        { username: { startsWith: USERNAME_PREFIX } },
        { email: { endsWith: EMAIL_SUFFIX } },
      ],
    },
    select: { id: true },
  });
  const ids = owned.map((user) => user.id);
  await prisma.session.deleteMany();
  await prisma.householdMember.deleteMany();
  await prisma.household.deleteMany();
  if (ids.length > 0) {
    await prisma.userDataRecord.deleteMany({
      where: { createdById: { in: ids } },
    });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
}
