import { Test, type TestingModule } from '@nestjs/testing';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { ReferenceImportJobModule } from '../src/jobs/reference-import-job.module.js';
import { ReferenceImportQueueService } from '../src/jobs/reference-import-queue.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { readRedisConnection } from '../src/jobs/redis-config.js';
import { redisErrorMessage } from '../src/jobs/redis-error.js';
import { pingRedis } from '../src/jobs/redis-ping.js';
import { catalogFoods, deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the USDA import job tests.',
  );
}
const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the USDA import job tests.',
  );
}

const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  '../src/nutrition/fixtures',
);
const VERSION = 'FoodData Central fixture job';
const SOURCE_IDS = ['321358', '167512', '555001', '777001'];

describe('USDA import job', () => {
  let prisma: PrismaService;
  let moduleRef: TestingModule;
  let queue: ReferenceImportQueueService;
  let adminId = '';
  let memberId = '';
  let householdId = '';
  const previousRoot = process.env.USDA_IMPORT_ROOT;

  beforeAll(async () => {
    process.env.USDA_IMPORT_ROOT = fixtures;
    try {
      await pingRedis(readRedisConnection());
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }
    prisma = new PrismaService();
    await prisma.$connect();
    await deleteCatalogFoods(prisma, {
      where: { source: 'USDA_FDC', sourceId: { in: SOURCE_IDS } },
    });
    await prisma.referenceImport.deleteMany({
      where: { datasetVersion: { startsWith: VERSION } },
    });

    moduleRef = await Test.createTestingModule({
      imports: [ReferenceImportJobModule],
    }).compile();
    await moduleRef.init();
    queue = moduleRef.get(ReferenceImportQueueService);

    const users = new UserRepository(prisma);
    const households = new HouseholdRepository(prisma);
    const hasher = new PasswordHasher();
    const household = await households.ensureDefault('USDA Job Household');
    householdId = household.id;
    const admin = await users.create({
      username: `usda-job-admin-${crypto.randomUUID()}`,
      displayName: 'USDA Job Admin',
      role: 'ADMIN',
      passwordHash: await hasher.hash('usda-job-admin-password'),
    });
    const member = await users.create({
      username: `usda-job-member-${crypto.randomUUID()}`,
      displayName: 'USDA Job Member',
      role: 'MEMBER',
      passwordHash: await hasher.hash('usda-job-member-password'),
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
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      await prisma.$disconnect();
    }
  });

  it('imports the fixture from the worker and does not publish branded foods', async () => {
    const jobId = await queue.enqueue({
      sourceCode: 'USDA_FDC',
      domain: 'nutrition',
      path: 'usda-sample',
      datasetVersion: VERSION,
      includeBranded: false,
      keepStaging: false,
      requestedByUserId: adminId,
      activeHouseholdId: householdId,
    });
    const result = await queue.waitForJob(jobId);
    expect(result.datasets).toHaveLength(1);
    expect(result.datasets[0]).toMatchObject({
      foodCount: 2,
      includeBranded: false,
      keepStaging: false,
      skippedBrandedFoods: 1,
    });
    expect(result.datasets[0]?.stagingPurgedAt).toEqual(expect.any(String));
    const foods = await catalogFoods(prisma).findMany({
      where: { source: 'USDA_FDC', sourceId: { in: SOURCE_IDS } },
      select: { sourceId: true },
      orderBy: { sourceId: 'asc' },
    });
    expect(foods.map((food) => food.sourceId)).toEqual(['167512', '321358']);
    const importId = result.datasets[0]?.importId ?? '';
    expect(await prisma.usdaFood.count({ where: { importId } })).toBe(0);
  });

  it('fails a member and a path outside the allowed directory', async () => {
    const memberJob = await queue.enqueue({
      sourceCode: 'USDA_FDC',
      domain: 'nutrition',
      path: 'usda-sample',
      datasetVersion: `${VERSION} member`,
      includeBranded: false,
      keepStaging: false,
      requestedByUserId: memberId,
      activeHouseholdId: householdId,
    });
    await expect(queue.waitForJob(memberJob)).rejects.toThrow(
      /Admin role is required/,
    );

    const outside = await queue.enqueue({
      sourceCode: 'USDA_FDC',
      domain: 'nutrition',
      path: '/etc',
      datasetVersion: `${VERSION} outside`,
      includeBranded: true,
      keepStaging: true,
      requestedByUserId: adminId,
      activeHouseholdId: householdId,
    });
    await expect(queue.waitForJob(outside)).rejects.toThrow(
      /outside the allowed directory/,
    );
    expect(
      await prisma.referenceImport.count({
        where: { datasetVersion: { startsWith: `${VERSION} outside` } },
      }),
    ).toBe(0);
  });
});
