import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';
import type { LinkedFoodRebuildResult } from '../catalog/linked-food.service.js';
import { LinkedFoodBusyError } from '../catalog/linked-food.errors.js';
import { QUEUE_PREFIX } from './example-job.js';
import {
  LINKED_FOOD_QUEUE_NAME,
  LINKED_FOOD_REBUILD_JOB_NAME,
  parseLinkedFoodRebuildJobData,
  type LinkedFoodRebuildJobData,
} from './linked-food-job.js';
import { LinkedFoodProcessor } from './linked-food.processor.js';
import { readRedisConnection } from './redis-config.js';
import { redisErrorMessage } from './redis-error.js';
import { toQueueConnection } from './redis-ping.js';

const COMPLETED_JOBS_KEPT = 100;

export interface LinkedFoodJobStatus {
  jobId: string;
  state: string;
  result: LinkedFoodRebuildResult | null;
  error: string | null;
}

@Injectable()
export class LinkedFoodQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LinkedFoodQueueService.name);
  private connection: ConnectionOptions | undefined;
  private queue:
    Queue<LinkedFoodRebuildJobData, LinkedFoodRebuildResult> | undefined;
  private worker:
    Worker<LinkedFoodRebuildJobData, LinkedFoodRebuildResult> | undefined;

  constructor(private readonly processor: LinkedFoodProcessor) {}

  async onModuleInit(): Promise<void> {
    const settings = readRedisConnection();
    const connection = toQueueConnection(settings, {
      connectionName: 'vita-linked-food',
    });
    this.connection = connection;
    this.queue = new Queue(LINKED_FOOD_QUEUE_NAME, {
      connection: toQueueConnection(settings, {
        connectionName: 'vita-linked-food',
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      }),
      prefix: QUEUE_PREFIX,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: COMPLETED_JOBS_KEPT,
        removeOnFail: COMPLETED_JOBS_KEPT,
      },
    });
    this.worker = new Worker(
      LINKED_FOOD_QUEUE_NAME,
      async (job) => this.processor.process(job),
      { connection, prefix: QUEUE_PREFIX, concurrency: 1 },
    );
    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `Linked food rebuild job ${job?.id ?? 'unknown'} failed: ${error.message}`,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    this.worker = undefined;
    this.queue = undefined;
    this.connection = undefined;
  }

  async enqueueRebuild(
    data: LinkedFoodRebuildJobData,
  ): Promise<{ jobId: string; state: 'queued' }> {
    const payload = parseLinkedFoodRebuildJobData(data);
    const queue = this.requireQueue();
    const active = await queue.getJobs(['waiting', 'active', 'delayed'], 0, 20);
    const existing = active.find((job) => typeof job.id === 'string');
    if (existing !== undefined && typeof existing.id === 'string') {
      return { jobId: existing.id, state: 'queued' };
    }
    let job: Job<LinkedFoodRebuildJobData, LinkedFoodRebuildResult>;
    try {
      job = await queue.add(LINKED_FOOD_REBUILD_JOB_NAME, payload);
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }
    if (typeof job.id !== 'string' || job.id === '') {
      throw new Error('Linked food rebuild job was enqueued without an id.');
    }
    return { jobId: job.id, state: 'queued' };
  }

  async getJob(jobId: string): Promise<LinkedFoodJobStatus> {
    const queue = this.requireQueue();
    const job = await queue.getJob(jobId);
    if (job === undefined) {
      throw new LinkedFoodBusyError(
        `Linked food rebuild job ${jobId} was not found.`,
      );
    }
    const state = await job.getState();
    return {
      jobId,
      state,
      result: state === 'completed' ? (job.returnvalue ?? null) : null,
      error: state === 'failed' ? job.failedReason : null,
    };
  }

  private requireQueue(): Queue<
    LinkedFoodRebuildJobData,
    LinkedFoodRebuildResult
  > {
    if (this.queue === undefined) {
      throw new Error('Linked food rebuild queue is not started.');
    }
    return this.queue;
  }
}
