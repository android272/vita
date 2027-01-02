import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  FoodRecord,
  FoodSearchPage,
  NutritionDataSourcesResponse,
} from '@vita/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import {
  catalogFoods,
  createCatalogFood,
  deleteCatalogFoods,
} from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the nutrition data source tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the nutrition data source tests.',
  );
}

const PASSWORD = 'data-sources-password';
const KITCHEN = ['recipes', 'pantry', 'food-log'] as const;

describe('nutrition data sources', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID().slice(0, 8);
  let homeId = '';
  let otherId = '';
  let memberId = '';
  let neighborId = '';
  let adminId = '';
  let memberCookie = '';
  let neighborCookie = '';
  let adminCookie = '';
  const foodIds: string[] = [];
  const importIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);

    const home = await households.create(`Sources ${run} Home`);
    const other = await households.create(`Sources ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `src-a-${run}`,
      displayName: 'Sources member',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `src-b-${run}`,
      displayName: 'Sources neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `src-admin-${run}`,
      displayName: 'Sources admin',
      role: 'ADMIN',
      passwordHash,
    });
    await households.addMember({
      userId: member.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: neighbor.id,
      householdId: other.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: admin.id,
      householdId: home.id,
      role: 'ADMIN',
    });
    memberId = member.id;
    neighborId = neighbor.id;
    adminId = admin.id;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await prisma.instanceModule.updateMany({
      where: { moduleId: { in: [...KITCHEN] } },
      data: { enabled: true },
    });

    memberCookie = await login(app, member.username ?? '', PASSWORD);
    neighborCookie = await login(app, neighbor.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      if (foodIds.length > 0) {
        await deleteCatalogFoods(prisma, { where: { id: { in: foodIds } } });
      }
      if (importIds.length > 0) {
        await prisma.referenceImport.deleteMany({
          where: { id: { in: importIds } },
        });
      }
      const userIds = [memberId, neighborId, adminId].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.household.deleteMany({
          where: { id: { in: householdIds } },
        });
      }
      await prisma.$disconnect();
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('lets a member and an admin read source status without admin import details', async () => {
    const usda = await createCatalogFood(prisma, {
      data: {
        name: `Sources butter ${run}`,
        source: 'USDA_FDC',
        sourceId: `src-${run}-usda`,
      },
    });
    foodIds.push(usda.id);
    const succeeded = await prisma.referenceImport.create({
      data: {
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        transformationVersion: 'test-1',
        licenseSnapshot: {
          licenseName: null,
          licenseUrl: null,
          extraLicenseName: null,
          extraLicenseUrl: null,
          attributionText: 'test',
          redistributionPolicy: 'unknown',
        },
        datasetVersion: `FoodData Central fixture ${run}`,
        loadedAt: new Date('2099-01-01T00:00:00.000Z'),
        translationStatus: 'SUCCEEDED',
        translatedAt: new Date('2099-01-01T00:05:00.000Z'),
        totalImportedCount: 1,
        entityCounts: { foods: 1 },
      },
    });
    const failed = await prisma.referenceImport.create({
      data: {
        sourceCode: 'CNF',
        domain: 'nutrition',
        transformationVersion: 'test-1',
        licenseSnapshot: {
          licenseName: null,
          licenseUrl: null,
          extraLicenseName: null,
          extraLicenseUrl: null,
          attributionText: 'test',
          redistributionPolicy: 'unknown',
        },
        datasetVersion: `CNF failed ${run}`,
        loadedAt: new Date('2026-12-26T12:00:00.000Z'),
        translationStatus: 'FAILED',
        errorMessage: `secret path /var/usda/${run}`,
        errorDetails: `row 12 file foods.csv ${run}`,
      },
    });
    importIds.push(succeeded.id, failed.id);

    const server = app.getHttpServer();
    const anonymous = await request(server).get('/nutrition/sources');
    expect(anonymous.status).toBe(401);

    const member = await request(server)
      .get('/nutrition/sources')
      .set('Cookie', memberCookie);
    const admin = await request(server)
      .get('/nutrition/sources')
      .set('Cookie', adminCookie);
    expect(member.status).toBe(200);
    expect(admin.status).toBe(200);

    const body = member.body as NutritionDataSourcesResponse;
    expect(body.sources.map((row) => row.source)).toEqual([
      'USDA_FDC',
      'CNF',
      'OPEN_FOOD_FACTS',
    ]);
    const usdaStatus = body.sources.find((row) => row.source === 'USDA_FDC');
    expect(usdaStatus?.imported).toBe(true);
    expect(usdaStatus?.foodCount).toBeGreaterThan(0);
    expect(usdaStatus?.datasetVersion).toBe(`FoodData Central fixture ${run}`);
    const cnfCount = await catalogFoods(prisma).count({
      where: { source: 'CNF', deletedAt: null },
    });
    const cnfStatus = body.sources.find((row) => row.source === 'CNF');
    expect(cnfStatus?.foodCount).toBe(cnfCount);
    expect(cnfStatus?.imported).toBe(cnfCount > 0);
    if (cnfCount === 0) {
      expect(cnfStatus?.datasetVersion).toBeNull();
    }
    const encoded = JSON.stringify(member.body);
    expect(encoded).not.toContain('errorMessage');
    expect(encoded).not.toContain('errorDetails');
    expect(encoded).not.toContain(`/var/usda/${run}`);
    expect(encoded).not.toContain('foods.csv');
    expect(encoded).not.toContain('keepStaging');
    expect(admin.body).toEqual(member.body);
  });

  it('finds an Open Food Facts product and hides another household custom food', async () => {
    const off = await createCatalogFood(prisma, {
      data: {
        name: `Hazelnut spread ${run}`,
        brand: 'Sample',
        source: 'OPEN_FOOD_FACTS',
        sourceId: `src-${run}-off`,
      },
    });
    foodIds.push(off.id);

    const custom = await request(app.getHttpServer())
      .post('/foods')
      .set('Cookie', memberCookie)
      .send({ name: `Secret herb ${run}` });
    expect(custom.status).toBe(201);
    const customFood = custom.body as FoodRecord;
    foodIds.push(customFood.id);

    const search = await request(app.getHttpServer())
      .get('/foods')
      .query({ q: `Hazelnut spread ${run}` })
      .set('Cookie', memberCookie);
    expect(search.status).toBe(200);
    const page = search.body as FoodSearchPage;
    expect(page.foods.some((row) => row.id === off.id)).toBe(true);
    expect(page.foods.find((row) => row.id === off.id)?.source).toBe(
      'OPEN_FOOD_FACTS',
    );

    const opened = await request(app.getHttpServer())
      .get(`/foods/${off.id}`)
      .set('Cookie', memberCookie);
    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({
      id: off.id,
      name: `Hazelnut spread ${run}`,
      brand: 'Sample',
      source: 'OPEN_FOOD_FACTS',
    });

    const hidden = await request(app.getHttpServer())
      .get(`/foods/${customFood.id}`)
      .set('Cookie', neighborCookie);
    expect(hidden.status).toBe(404);
    expect(hidden.body.message).toBe('Food was not found.');
    expect(JSON.stringify(hidden.body)).not.toContain(`Secret herb ${run}`);
  });
});

async function login(
  app: INestApplication,
  username: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ identifier: username, password });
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
  if (match === undefined) {
    throw new Error('Login did not set a session cookie.');
  }
  const separator = match.indexOf(';');
  return separator === -1 ? match : match.slice(0, separator);
}
