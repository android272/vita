import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JobsService } from '../src/jobs/jobs.service.js';
import { JobsModule } from '../src/jobs/jobs.module.js';
import { readRedisConnection } from '../src/jobs/redis-config.js';
import { redisErrorMessage } from '../src/jobs/redis-error.js';
import { pingRedis } from '../src/jobs/redis-ping.js';

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the job tests.',
  );
}

describe('example job', () => {
  let moduleRef: TestingModule;
  let jobs: JobsService;

  beforeAll(async () => {
    try {
      await pingRedis(readRedisConnection());
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }

    moduleRef = await Test.createTestingModule({
      imports: [JobsModule],
    }).compile();
    await moduleRef.init();
    jobs = moduleRef.get(JobsService);
  });

  afterAll(async () => {
    if (moduleRef === undefined) {
      return;
    }
    await moduleRef.close();
  });

  it('enqueues and processes an echo job', async () => {
    const message = `echo-${crypto.randomUUID()}`;
    const jobId = await jobs.enqueueExample({ message });
    const result = await jobs.waitForExampleJob(jobId);

    expect(result).toEqual({ message });
  });

  it('fails an echo job when the message is empty', async () => {
    const jobId = await jobs.enqueueExample({ message: '   ' });

    await expect(jobs.waitForExampleJob(jobId)).rejects.toThrow(
      /Example job message is empty/,
    );
  });
});
