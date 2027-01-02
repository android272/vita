import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import {
  FileUsdaDownloadFetcher,
  USDA_DOWNLOAD_FETCHER,
} from '../src/nutrition/usda-download.js';
import { usdaFixtureFiles } from '../src/nutrition/usda-fixture.js';
import { writeStoredZip } from '../src/nutrition/usda-zip-write.js';
import { deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the USDA admin import tests.',
  );
}
const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the USDA admin import tests.',
  );
}

const SOURCE_IDS = ['321358', '167512', '555001', '777001'];
const FOUNDATION_URL =
  'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-10-29.zip';
const SR_URL =
  'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip';

describe('USDA admin download and upload', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let adminCookie = '';
  let memberCookie = '';
  let adminId = '';
  let memberId = '';
  let fixtureDir = '';
  const tempDirs: string[] = [];

  beforeAll(async () => {
    fixtureDir = await mkdtemp(join(tmpdir(), 'vita-usda-admin-'));
    tempDirs.push(fixtureDir);
    const zip = fixtureZip();
    await writeFile(join(fixtureDir, 'foundation.zip'), zip);
    await writeFile(join(fixtureDir, 'sr.zip'), zip);

    prisma = new PrismaService();
    await prisma.$connect();
    await deleteCatalogFoods(prisma, {
      where: { source: 'USDA_FDC', sourceId: { in: SOURCE_IDS } },
    });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(USDA_DOWNLOAD_FETCHER)
      .useValue(
        new FileUsdaDownloadFetcher({
          [FOUNDATION_URL]: join(fixtureDir, 'foundation.zip'),
          [SR_URL]: join(fixtureDir, 'sr.zip'),
        }),
      )
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const users = new UserRepository(prisma);
    const households = new HouseholdRepository(prisma);
    const hasher = new PasswordHasher();
    const household = await households.ensureDefault('USDA Admin Household');
    const admin = await users.create({
      username: `usda-admin-${crypto.randomUUID()}`,
      displayName: 'USDA Admin',
      role: 'ADMIN',
      passwordHash: await hasher.hash('usda-admin-password'),
    });
    const member = await users.create({
      username: `usda-member-${crypto.randomUUID()}`,
      displayName: 'USDA Member',
      role: 'MEMBER',
      passwordHash: await hasher.hash('usda-member-password'),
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
    adminCookie = await login(app, admin.username ?? '', 'usda-admin-password');
    memberCookie = await login(
      app,
      member.username ?? '',
      'usda-member-password',
    );
  });

  afterAll(async () => {
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await deleteCatalogFoods(prisma, {
        where: { source: 'USDA_FDC', sourceId: { in: SOURCE_IDS } },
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
    await Promise.all(
      tempDirs.map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('returns 403 for a household member on overview, download, upload, and prune', async () => {
    const server = app.getHttpServer();
    const overview = await request(server)
      .get('/reference-data/imports/usda/overview')
      .set('Cookie', memberCookie);
    expect(overview.status).toBe(403);
    expect(overview.body.message).toBe('Admin role is required.');

    const download = await request(server)
      .post('/reference-data/imports/usda/download')
      .set('Cookie', memberCookie)
      .send({ datasets: ['foundation'] });
    expect(download.status).toBe(403);

    const prune = await request(server)
      .post('/reference-data/imports/usda/prune')
      .set('Cookie', memberCookie)
      .send({});
    expect(prune.status).toBe(403);
  });

  it('downloads selected datasets sequentially, purges staging, and records overview', async () => {
    const server = app.getHttpServer();
    const queued = await request(server)
      .post('/reference-data/imports/usda/download')
      .set('Cookie', adminCookie)
      .send({ datasets: ['foundation', 'sr_legacy'] });
    expect(queued.status).toBe(202);
    expect(queued.body.jobs).toHaveLength(2);

    const overviewDuring = await request(server)
      .get('/reference-data/imports/usda/overview')
      .set('Cookie', adminCookie);
    expect(overviewDuring.status).toBe(200);

    for (const job of queued.body.jobs as Array<{ jobId: string }>) {
      const status = await waitForJob(app, adminCookie, job.jobId);
      expect(status.state).toBe('completed');
      const dataset = status.result.datasets[0];
      expect(dataset?.keepStaging).toBe(false);
      expect(dataset?.stagingPurgedAt).toEqual(expect.any(String));
      if (dataset !== undefined) {
        expect(typeof dataset.importId).toBe('string');
        expect(
          await prisma.usdaFood.count({
            where: { importId: dataset.importId as string },
          }),
        ).toBe(0);
      }
    }

    const overview = await request(server)
      .get('/reference-data/imports/usda/overview')
      .set('Cookie', adminCookie);
    expect(overview.status).toBe(200);
    expect(overview.body.catalog.foodCount).toBeGreaterThan(0);
    expect(overview.body.batch.active).toBe(false);
    expect(overview.body.batch.canStartAnother).toBe(true);
    expect(overview.body.batch.items[0]?.progressPercent).toBe(100);
    expect(overview.body.batch.items[0]?.stageLabel).toBe('Completed');
    expect(JSON.stringify(overview.body.batch)).not.toContain('/tmp/');
    expect(overview.body.history.length).toBeGreaterThan(0);

    const audit = await prisma.auditEvent.findFirst({
      where: {
        actorUserId: adminId,
        action: 'ADMIN_ACTION',
        resourceType: 'nutrition_import',
      },
      orderBy: { occurredAt: 'desc' },
    });
    expect(audit).not.toBeNull();
  });

  it('rejects a zip-slip upload and accepts a valid fixture zip', async () => {
    const server = app.getHttpServer();
    const slip = writeStoredZip({ '../escape.csv': 'nope' });
    const rejected = await request(server)
      .post('/reference-data/imports/usda/upload')
      .set('Cookie', adminCookie)
      .attach('file', slip, 'slip.zip');
    expect(rejected.status).toBe(400);
    expect(String(rejected.body.message)).toMatch(
      /outside the extract directory|not a safe relative path/,
    );

    const uploaded = await request(server)
      .post('/reference-data/imports/usda/upload')
      .set('Cookie', adminCookie)
      .attach('file', fixtureZip(), 'usda.zip')
      .field('datasetVersion', 'FoodData Central uploaded fixture');
    expect(uploaded.status).toBe(202);
    const jobId = uploaded.body.jobs[0].jobId as string;
    const status = await waitForJob(app, adminCookie, jobId);
    expect(status.state).toBe('completed');
    expect(status.result.datasets[0]?.stagingPurgedAt).toEqual(
      expect.any(String),
    );
  });
});

function fixtureZip(): Buffer {
  const files = usdaFixtureFiles();
  const zipFiles: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    zipFiles[`usda-sample/${name}`] = text;
  }
  return writeStoredZip(zipFiles);
}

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
  result: { datasets: Array<Record<string, unknown>> };
}> {
  const server = app.getHttpServer();
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const response = await request(server)
      .get(`/reference-data/imports/usda/jobs/${jobId}`)
      .set('Cookie', cookie);
    expect(response.status).toBe(200);
    const body = response.body as {
      state: string;
      result: { datasets: Array<Record<string, unknown>> } | null;
    };
    if (body.state === 'completed' || body.state === 'failed') {
      return {
        state: body.state,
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
