import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LinkedFoodJobModule } from '../src/jobs/linked-food-job.module.js';
import { LinkedFoodQueueService } from '../src/jobs/linked-food-queue.service.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { readRedisConnection } from '../src/jobs/redis-config.js';
import { redisErrorMessage } from '../src/jobs/redis-error.js';
import { pingRedis } from '../src/jobs/redis-ping.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL before running the linked food job tests.',
  );
}
const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis before running the linked food job tests.',
  );
}

describe('linked food rebuild job', () => {
  let prisma: PrismaService;
  let moduleRef: TestingModule;
  let queue: LinkedFoodQueueService;
  let adminId = '';
  let memberId = '';
  let householdId = '';

  beforeAll(async () => {
    try {
      await pingRedis(readRedisConnection());
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }
    prisma = new PrismaService();
    await prisma.$connect();
    moduleRef = await Test.createTestingModule({
      imports: [LinkedFoodJobModule],
    }).compile();
    await moduleRef.init();
    queue = moduleRef.get(LinkedFoodQueueService);
    const users = new UserRepository(prisma);
    const households = new HouseholdRepository(prisma);
    const hasher = new PasswordHasher();
    const household = await households.ensureDefault('Linked Job Household');
    householdId = household.id;
    const admin = await users.create({
      username: `linked-job-admin-${crypto.randomUUID()}`,
      displayName: 'Linked Job Admin',
      role: 'ADMIN',
      passwordHash: await hasher.hash('linked-job-admin-password'),
    });
    const member = await users.create({
      username: `linked-job-member-${crypto.randomUUID()}`,
      displayName: 'Linked Job Member',
      role: 'MEMBER',
      passwordHash: await hasher.hash('linked-job-member-password'),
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
    if (moduleRef !== undefined) {
      await moduleRef.close();
    }
    if (prisma !== undefined) {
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

  it('rebuilds for an admin and fails after a member is queued', async () => {
    const queued = await queue.enqueueRebuild({
      linkedFoodId: null,
      requestedByUserId: adminId,
      activeHouseholdId: householdId,
    });
    const finished = await waitForJob(queue, queued.jobId);
    expect(finished.state).toBe('completed');

    const denied = await queue.enqueueRebuild({
      linkedFoodId: null,
      requestedByUserId: memberId,
      activeHouseholdId: householdId,
    });
    const failed = await waitForJob(queue, denied.jobId);
    expect(failed.state).toBe('failed');
  });
});

async function waitForJob(
  queue: LinkedFoodQueueService,
  jobId: string,
): Promise<{ state: string }> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const status = await queue.getJob(jobId);
    if (status.state === 'completed' || status.state === 'failed') {
      return status;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
  }
  throw new Error(`Linked food job ${jobId} did not finish.`);
}
