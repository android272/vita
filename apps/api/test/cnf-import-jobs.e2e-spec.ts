import { Test, type TestingModule } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { QUEUE_PREFIX } from '../src/jobs/example-job.js';
import { ReferenceImportJobModule } from '../src/jobs/reference-import-job.module.js';
import { ReferenceImportQueueService } from '../src/jobs/reference-import-queue.service.js';
import { REFERENCE_IMPORT_QUEUE_NAME } from '../src/jobs/reference-import-job.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { readRedisConnection } from '../src/jobs/redis-config.js';
import { redisErrorMessage } from '../src/jobs/redis-error.js';
import { pingRedis } from '../src/jobs/redis-ping.js';
import { toQueueConnection } from '../src/jobs/redis-ping.js';
import {
  CNF_DOWNLOAD_FETCHER,
  FileCnfDownloadFetcher,
} from '../src/nutrition/cnf/cnf-download.js';
import { officialCnfDataset } from '../src/nutrition/cnf/cnf-datasets.js';
import { cnfFixtureFiles } from '../src/nutrition/cnf/cnf-fixture.js';
import { writeStoredZip } from '../src/nutrition/usda-zip-write.js';
import { createUsdaTempDir } from '../src/nutrition/usda-temp.js';
import { catalogFoods, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the CNF import job tests.',
  );
}
const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the CNF import job tests.',
  );
}

const VERSION = 'Canadian Nutrient File fixture job';
const SOURCE_IDS = ['10', '12'];

describe('CNF import job', () => {
  let prisma: PrismaService;
  let moduleRef: TestingModule;
  let queue: ReferenceImportQueueService;
  let adminId = '';
  let memberId = '';
  let householdId = '';
  let fixtureZip = '';
  const temps: string[] = [];
  const previousRoot = process.env.USDA_IMPORT_ROOT;

  beforeAll(async () => {
    try {
      await pingRedis(readRedisConnection());
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }
    const fixtureDir = await mkdtemp(join(tmpdir(), 'vita-cnf-job-'));
    temps.push(fixtureDir);
    fixtureZip = join(fixtureDir, 'cnf.zip');
    const files = cnfFixtureFiles();
    const zipFiles: Record<string, string> = {};
    for (const [name, text] of Object.entries(files)) {
      zipFiles[`cnf-sample/${name}`] = text;
    }
    await writeFile(fixtureZip, writeStoredZip(zipFiles));
    process.env.USDA_IMPORT_ROOT = fixtureDir;

    prisma = new PrismaService();
    await prisma.$connect();
    await deleteCatalogFoods(prisma, {
      where: { source: 'CNF', sourceId: { in: SOURCE_IDS } },
    });
    await prisma.referenceImport.deleteMany({
      where: { datasetVersion: { startsWith: VERSION } },
    });

    moduleRef = await Test.createTestingModule({
      imports: [ReferenceImportJobModule],
    })
      .overrideProvider(CNF_DOWNLOAD_FETCHER)
      .useValue(
        new FileCnfDownloadFetcher({
          [officialCnfDataset('cnf_2026').downloadUrl]: fixtureZip,
        }),
      )
      .compile();
    await moduleRef.init();
    queue = moduleRef.get(ReferenceImportQueueService);

    const users = new UserRepository(prisma);
    const households = new HouseholdRepository(prisma);
    const hasher = new PasswordHasher();
    const household = await households.ensureDefault('CNF Job Household');
    householdId = household.id;
    const admin = await users.create({
      username: `cnf-job-admin-${crypto.randomUUID()}`,
      displayName: 'CNF Job Admin',
      role: 'ADMIN',
      passwordHash: await hasher.hash('cnf-job-admin-password'),
    });
    const member = await users.create({
      username: `cnf-job-member-${crypto.randomUUID()}`,
      displayName: 'CNF Job Member',
      role: 'MEMBER',
      passwordHash: await hasher.hash('cnf-job-member-password'),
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
  });

  afterAll(async () => {
    if (previousRoot === undefined) {
      delete process.env.USDA_IMPORT_ROOT;
    } else {
      process.env.USDA_IMPORT_ROOT = previousRoot;
    }
    if (moduleRef !== undefined) {
      await moduleRef.close();
    }
    if (prisma !== undefined) {
      await deleteCatalogFoods(prisma, {
        where: { source: 'CNF', sourceId: { in: SOURCE_IDS } },
      });
      await prisma.referenceImport.deleteMany({
        where: { datasetVersion: { startsWith: VERSION } },
      });
      const userIds = [adminId, memberId].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await prisma.$disconnect();
    }
    await Promise.all(
      temps.map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('downloads the fixture, imports it, and deletes the temp directory', async () => {
    const workDir = await createUsdaTempDir();
    const jobId = await queue.enqueueCnfAcquire({
      sourceCode: 'CNF',
      domain: 'nutrition',
      source: 'download',
      datasetId: 'cnf_2026',
      datasetVersion: VERSION,
      downloadUrl: officialCnfDataset('cnf_2026').downloadUrl,
      zipPath: null,
      workDir,
      keepStaging: false,
      requestedByUserId: adminId,
      activeHouseholdId: householdId,
      batchId: crypto.randomUUID(),
      datasetIndex: 1,
      datasetCount: 1,
    });
    const result = await queue.waitForCnfJob(jobId);
    expect(result.datasets).toHaveLength(1);
    expect(result.datasets[0]?.foodCount).toBe(2);
    expect(result.datasets[0]?.stagingPurgedAt).toEqual(expect.any(String));
    await expect(access(workDir)).rejects.toThrow();
    const foods = await catalogFoods(prisma).findMany({
      where: { source: 'CNF', sourceId: { in: SOURCE_IDS } },
      select: { sourceId: true },
      orderBy: { sourceId: 'asc' },
    });
    expect(foods.map((food) => food.sourceId)).toEqual(['10', '12']);
  });

  it('cleans temp files after a failed acquire and denies a member', async () => {
    const workDir = await createUsdaTempDir();
    const zipPath = join(workDir, 'upload.zip');
    await writeFile(zipPath, writeStoredZip({ 'notes.txt': 'nope' }));
    const failedJob = await queue.enqueueCnfAcquire({
      sourceCode: 'CNF',
      domain: 'nutrition',
      source: 'upload',
      datasetId: 'upload',
      datasetVersion: `${VERSION} failed`,
      downloadUrl: null,
      zipPath,
      workDir,
      keepStaging: false,
      requestedByUserId: adminId,
      activeHouseholdId: householdId,
      batchId: crypto.randomUUID(),
      datasetIndex: 1,
      datasetCount: 1,
    });
    await expect(queue.waitForCnfJob(failedJob)).rejects.toThrow();
    await expect(access(workDir)).rejects.toThrow();

    const memberJob = await queue.enqueueCnf({
      sourceCode: 'CNF',
      domain: 'nutrition',
      path: fixtureZip,
      datasetVersion: `${VERSION} member`,
      keepStaging: false,
      requestedByUserId: memberId,
      activeHouseholdId: householdId,
    });
    await expect(queue.waitForCnfJob(memberJob)).rejects.toThrow(
      /Admin role is required/,
    );
  });

  it('fails when an admin is demoted before the worker runs', async () => {
    const settings = readRedisConnection();
    const control = new Queue(REFERENCE_IMPORT_QUEUE_NAME, {
      connection: toQueueConnection(settings, {
        connectionName: 'vita-cnf-job-pause',
      }),
      prefix: QUEUE_PREFIX,
    });
    await control.pause();
    const workDir = await createUsdaTempDir();
    try {
      const jobId = await queue.enqueueCnfAcquire({
        sourceCode: 'CNF',
        domain: 'nutrition',
        source: 'download',
        datasetId: 'cnf_2026',
        datasetVersion: `${VERSION} demoted`,
        downloadUrl: officialCnfDataset('cnf_2026').downloadUrl,
        zipPath: null,
        workDir,
        keepStaging: false,
        requestedByUserId: adminId,
        activeHouseholdId: householdId,
        batchId: crypto.randomUUID(),
        datasetIndex: 1,
        datasetCount: 1,
      });
      await prisma.user.update({
        where: { id: adminId },
        data: { role: 'MEMBER' },
      });
      await control.resume();
      await expect(queue.waitForCnfJob(jobId)).rejects.toThrow(
        /Admin role is required/,
      );
    } finally {
      await prisma.user.update({
        where: { id: adminId },
        data: { role: 'ADMIN' },
      });
      await control.close();
    }
  });
});
