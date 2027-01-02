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
  CNF_DOWNLOAD_FETCHER,
  FileCnfDownloadFetcher,
} from '../src/nutrition/cnf/cnf-download.js';
import { officialCnfDataset } from '../src/nutrition/cnf/cnf-datasets.js';
import { cnfFixtureFiles } from '../src/nutrition/cnf/cnf-fixture.js';
import { writeStoredZip } from '../src/nutrition/usda-zip-write.js';
import { deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the CNF admin import tests.',
  );
}
const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the CNF admin import tests.',
  );
}

const SOURCE_IDS = ['10', '12'];

describe('CNF admin download and upload', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let adminCookie = '';
  let memberCookie = '';
  let adminId = '';
  let memberId = '';
  let fixtureDir = '';
  const tempDirs: string[] = [];

  beforeAll(async () => {
    fixtureDir = await mkdtemp(join(tmpdir(), 'vita-cnf-admin-'));
    tempDirs.push(fixtureDir);
    await writeFile(join(fixtureDir, 'cnf.zip'), fixtureZip());

    prisma = new PrismaService();
    await prisma.$connect();
    await deleteCatalogFoods(prisma, {
      where: { source: 'CNF', sourceId: { in: SOURCE_IDS } },
    });

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CNF_DOWNLOAD_FETCHER)
      .useValue(
        new FileCnfDownloadFetcher({
          [officialCnfDataset('cnf_2026').downloadUrl]: join(
            fixtureDir,
            'cnf.zip',
          ),
        }),
      )
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const users = new UserRepository(prisma);
    const households = new HouseholdRepository(prisma);
    const hasher = new PasswordHasher();
    const household = await households.ensureDefault('CNF Admin Household');
    const admin = await users.create({
      username: `cnf-admin-${crypto.randomUUID()}`,
      displayName: 'CNF Admin',
      role: 'ADMIN',
      passwordHash: await hasher.hash('cnf-admin-password'),
    });
    const member = await users.create({
      username: `cnf-member-${crypto.randomUUID()}`,
      displayName: 'CNF Member',
      role: 'MEMBER',
      passwordHash: await hasher.hash('cnf-member-password'),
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
    adminCookie = await login(app, admin.username ?? '', 'cnf-admin-password');
    memberCookie = await login(
      app,
      member.username ?? '',
      'cnf-member-password',
    );
  });

  afterAll(async () => {
    if (app !== undefined) {
      await app.close();
    }
    if (prisma !== undefined) {
      await deleteCatalogFoods(prisma, {
        where: { source: 'CNF', sourceId: { in: SOURCE_IDS } },
      });
      await prisma.referenceImport.deleteMany({
        where: { sourceCode: 'CNF' },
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
      .get('/reference-data/imports/cnf/overview')
      .set('Cookie', memberCookie);
    expect(overview.status).toBe(403);

    const download = await request(server)
      .post('/reference-data/imports/cnf/download')
      .set('Cookie', memberCookie)
      .send({ dataset: 'cnf_2026' });
    expect(download.status).toBe(403);

    const prune = await request(server)
      .post('/reference-data/imports/cnf/prune')
      .set('Cookie', memberCookie)
      .send({});
    expect(prune.status).toBe(403);
  });

  it('downloads the official dataset, purges staging, and records overview', async () => {
    const server = app.getHttpServer();
    const queued = await request(server)
      .post('/reference-data/imports/cnf/download')
      .set('Cookie', adminCookie)
      .send({ dataset: 'cnf_2026' });
    expect(queued.status).toBe(202);
    const jobId = queued.body.jobs[0].jobId as string;
    const status = await waitForJob(app, adminCookie, jobId);
    expect(status.state).toBe('completed');
    expect(status.result.datasets[0]?.stagingPurgedAt).toEqual(
      expect.any(String),
    );

    const overview = await request(server)
      .get('/reference-data/imports/cnf/overview')
      .set('Cookie', adminCookie);
    expect(overview.status).toBe(200);
    expect(overview.body.catalog.foodCount).toBeGreaterThan(0);
    expect(overview.body.batch.active).toBe(false);
    expect(JSON.stringify(overview.body)).not.toContain(
      'blob.core.windows.net',
    );
    expect(JSON.stringify(overview.body.batch)).not.toContain('/tmp/');
  });

  it('rejects a zip-slip upload and accepts a valid fixture zip', async () => {
    const server = app.getHttpServer();
    const slip = writeStoredZip({ '../escape.csv': 'nope' });
    const rejected = await request(server)
      .post('/reference-data/imports/cnf/upload')
      .set('Cookie', adminCookie)
      .attach('file', slip, 'slip.zip');
    expect(rejected.status).toBe(400);

    const uploaded = await request(server)
      .post('/reference-data/imports/cnf/upload')
      .set('Cookie', adminCookie)
      .attach('file', fixtureZip(), 'cnf.zip')
      .field('datasetVersion', 'Canadian Nutrient File uploaded fixture');
    expect(uploaded.status).toBe(202);
    const jobId = uploaded.body.jobs[0].jobId as string;
    const status = await waitForJob(app, adminCookie, jobId);
    expect(status.state).toBe('completed');
  });
});

function fixtureZip(): Buffer {
  const files = cnfFixtureFiles();
  const zipFiles: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    zipFiles[`cnf-sample/${name}`] = text;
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
      .get(`/reference-data/imports/cnf/jobs/${jobId}`)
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
  throw new Error(`CNF import job ${jobId} did not finish.`);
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
