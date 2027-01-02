import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { catalogFoods, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the USDA import HTTP tests.',
  );
}
const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the USDA import HTTP tests.',
  );
}

const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  '../src/nutrition/fixtures',
);
const VERSION = 'FoodData Central fixture http';
const SOURCE_IDS = ['321358', '167512', '555001', '777001', '555901'];

describe('USDA import HTTP', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let moduleRef: TestingModule;
  let adminCookie = '';
  let memberCookie = '';
  let adminId = '';
  let memberId = '';
  const previousRoot = process.env.USDA_IMPORT_ROOT;

  beforeAll(async () => {
    process.env.USDA_IMPORT_ROOT = fixtures;
    prisma = new PrismaService();
    await prisma.$connect();
    await deleteCatalogFoods(prisma, {
      where: { source: 'USDA_FDC', sourceId: { in: SOURCE_IDS } },
    });
    await prisma.referenceImport.deleteMany({
      where: { datasetVersion: { startsWith: VERSION } },
    });

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const users = new UserRepository(prisma);
    const households = new HouseholdRepository(prisma);
    const hasher = new PasswordHasher();
    const household = await households.ensureDefault('USDA HTTP Household');
    const adminPassword = 'usda-http-admin-password';
    const memberPassword = 'usda-http-member-password';
    const admin = await users.create({
      username: `usda-http-admin-${crypto.randomUUID()}`,
      displayName: 'USDA HTTP Admin',
      role: 'ADMIN',
      passwordHash: await hasher.hash(adminPassword),
    });
    const member = await users.create({
      username: `usda-http-member-${crypto.randomUUID()}`,
      displayName: 'USDA HTTP Member',
      role: 'MEMBER',
      passwordHash: await hasher.hash(memberPassword),
    });
    adminId = admin.id;
    memberId = member.id;
    await households.addMember({
      userId: admin.id,
      householdId: household.id,
      role: 'ADMIN',
    });
    await households.addMember({
      userId: member.id,
      householdId: household.id,
      role: 'MEMBER',
    });
    adminCookie = await login(app, admin.username ?? '', adminPassword);
    memberCookie = await login(app, member.username ?? '', memberPassword);
  });

  afterAll(async () => {
    if (previousRoot === undefined) {
      delete process.env.USDA_IMPORT_ROOT;
    } else {
      process.env.USDA_IMPORT_ROOT = previousRoot;
    }
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await deleteCatalogFoods(prisma, {
        where: { source: 'USDA_FDC', sourceId: { in: SOURCE_IDS } },
      });
      await prisma.nutrient.deleteMany({
        where: { code: { in: ['203', '208', 'calories', 'protein'] } },
      });
      await prisma.referenceImport.deleteMany({
        where: { datasetVersion: { startsWith: VERSION } },
      });
      const userIds = [adminId, memberId].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await prisma.$disconnect();
    }
  });

  it('requires an instance admin', async () => {
    const server = app.getHttpServer();
    const missing = await request(server)
      .post('/reference-data/imports/usda')
      .send({
        path: 'usda-sample',
        datasetVersion: VERSION,
      });
    expect(missing.status).toBe(401);
    expect(missing.body.message).toBe('Authentication is required.');

    const member = await request(server)
      .post('/reference-data/imports/usda')
      .set('Cookie', memberCookie)
      .send({ path: 'usda-sample', datasetVersion: VERSION });
    expect(member.status).toBe(403);
    expect(member.body.message).toBe('Admin role is required.');
  });

  it('rejects a path outside USDA_IMPORT_ROOT and a missing root', async () => {
    const server = app.getHttpServer();
    const outside = await request(server)
      .post('/reference-data/imports/usda')
      .set('Cookie', adminCookie)
      .send({ path: '/etc', datasetVersion: VERSION });
    expect(outside.status).toBe(400);
    expect(outside.body.message).toMatch(/outside the allowed directory/);

    delete process.env.USDA_IMPORT_ROOT;
    try {
      const missingRoot = await request(server)
        .post('/reference-data/imports/usda')
        .set('Cookie', adminCookie)
        .send({ path: 'usda-sample', datasetVersion: VERSION });
      expect(missingRoot.status).toBe(400);
      expect(missingRoot.body.message).toMatch(/USDA_IMPORT_ROOT is not set/);
    } finally {
      process.env.USDA_IMPORT_ROOT = fixtures;
    }
  });

  it('queues an import and reports completion without branded foods', async () => {
    const server = app.getHttpServer();
    const queued = await request(server)
      .post('/reference-data/imports/usda')
      .set('Cookie', adminCookie)
      .send({
        path: 'usda-sample',
        datasetVersion: VERSION,
      });
    expect(queued.status).toBe(202);
    expect(queued.body.state).toBe('queued');
    const jobId = queued.body.jobId as string;
    expect(jobId).toMatch(/^[A-Za-z0-9_-]+$/);

    const status = await waitForJob(app, adminCookie, jobId);
    expect(status.state).toBe('completed');
    expect(status.error).toBeNull();
    const dataset = status.result.datasets[0];
    expect(dataset).toMatchObject({
      foodCount: 2,
      includeBranded: false,
      keepStaging: false,
      skippedBrandedFoods: 1,
    });
    if (dataset === undefined) {
      throw new Error('USDA import job returned no dataset.');
    }
    expect(dataset.stagingPurgedAt).toEqual(expect.any(String));

    const importId = dataset.importId as string;
    const audit = await request(server)
      .get(`/reference-data/imports/${importId}`)
      .set('Cookie', adminCookie);
    expect(audit.status).toBe(200);
    expect(audit.body).toMatchObject({
      id: importId,
      source: 'USDA_FDC',
      translationStatus: 'SUCCEEDED',
      entityCounts: { foods: 2 },
    });
    expect(audit.body.stagingPurgedAt).toEqual(expect.any(String));
    expect(audit.body.report).toMatchObject({
      version: 1,
      complete: true,
    });
    expect(audit.body.report.entities.foods.imported).toBe(2);

    const memberRead = await request(server)
      .get(`/reference-data/imports/${importId}`)
      .set('Cookie', memberCookie);
    expect(memberRead.status).toBe(403);
    expect(memberRead.body.message).toBe('Admin role is required.');

    const chips = await catalogFoods(prisma).findUnique({
      where: { source_sourceId: { source: 'USDA_FDC', sourceId: '555001' } },
    });
    expect(chips).toBeNull();
    expect(await prisma.usdaFood.count({ where: { importId } })).toBe(0);
  });

  it('prunes a kept import from the admin route', async () => {
    const server = app.getHttpServer();
    const queued = await request(server)
      .post('/reference-data/imports/usda')
      .set('Cookie', adminCookie)
      .send({
        path: 'usda-sample',
        datasetVersion: `${VERSION} keep`,
        keepStaging: true,
        includeBranded: false,
      });
    expect(queued.status).toBe(202);
    const status = await waitForJob(
      app,
      adminCookie,
      queued.body.jobId as string,
    );
    expect(status.state).toBe('completed');
    const dataset = status.result.datasets[0];
    if (dataset === undefined) {
      throw new Error('USDA import job returned no dataset.');
    }
    const importId = dataset.importId as string;
    expect(dataset.stagingPurgedAt).toBeNull();
    expect(
      await prisma.usdaFood.count({ where: { importId } }),
    ).toBeGreaterThan(0);

    const pruned = await request(server)
      .post('/reference-data/imports/usda/prune')
      .set('Cookie', adminCookie)
      .send({ importId });
    expect(pruned.status).toBe(200);
    expect(pruned.body.purgedImportCount).toBe(1);
    expect(pruned.body.purgedRowCount).toBeGreaterThan(0);
    expect(await prisma.usdaFood.count({ where: { importId } })).toBe(0);
    const audit = await prisma.referenceImport.findUniqueOrThrow({
      where: { id: importId },
    });
    expect(audit.stagingPurgedAt).toBeInstanceOf(Date);
    expect(audit.totalImportedCount).toBe(2);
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

async function waitForJob(
  app: INestApplication,
  cookie: string,
  jobId: string,
): Promise<{
  state: string;
  error: string | null;
  result: {
    datasets: Array<Record<string, unknown>>;
  };
}> {
  const server = app.getHttpServer();
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const response = await request(server)
      .get(`/reference-data/imports/usda/jobs/${jobId}`)
      .set('Cookie', cookie);
    expect(response.status).toBe(200);
    const body = response.body as {
      state: string;
      error: string | null;
      result: { datasets: Array<Record<string, unknown>> } | null;
    };
    if (body.state === 'completed' || body.state === 'failed') {
      expect(body.result).not.toBeNull();
      return {
        state: body.state,
        error: body.error,
        result: body.result ?? { datasets: [] },
      };
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
  }
  throw new Error(`USDA import job ${jobId} did not finish.`);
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
  return match.split(';')[0] ?? match;
}
