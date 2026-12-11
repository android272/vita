import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  Queue,
  QueueEvents,
  Worker,
  type ConnectionOptions,
  type Job,
} from 'bullmq';
import { ExampleProcessor } from './example.processor.js';
import {
  EXAMPLE_JOB_NAME,
  EXAMPLE_QUEUE_NAME,
  QUEUE_PREFIX,
  type ExampleJobData,
  type ExampleJobResult,
  parseExampleJobResult,
} from './example-job.js';
import { readRedisConnection } from './redis-config.js';
import { redisErrorMessage } from './redis-error.js';
import { pingRedis, toQueueConnection } from './redis-ping.js';

const EXAMPLE_JOB_TIMEOUT_MS = 10_000;
const COMPLETED_JOBS_KEPT = 100;
const CONNECTION_ERROR_LOG_INTERVAL_MS = 5_000;

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private connection: ConnectionOptions | undefined;
  private queue: Queue<ExampleJobData, ExampleJobResult> | undefined;
  private worker: Worker<ExampleJobData, ExampleJobResult> | undefined;
  private lastConnectionError = '';
  private lastConnectionErrorAt = 0;

  constructor(private readonly exampleProcessor: ExampleProcessor) {}

  async onModuleInit(): Promise<void> {
    const settings = readRedisConnection();
    const connection = toQueueConnection(settings, {
      connectionName: 'vita-api',
    });
    this.connection = connection;

    // Queue commands fail fast when Redis is down. The worker keeps BullMQ's
    // reconnect strategy so a later Redis recovery does not need an API restart.
    this.queue = new Queue<ExampleJobData, ExampleJobResult>(
      EXAMPLE_QUEUE_NAME,
      {
        connection: toQueueConnection(settings, {
          connectionName: 'vita-api',
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
        }),
        prefix: QUEUE_PREFIX,
        defaultJobOptions: {
          attempts: 1,
          removeOnComplete: COMPLETED_JOBS_KEPT,
          removeOnFail: COMPLETED_JOBS_KEPT,
        },
      },
    );
    this.worker = new Worker<ExampleJobData, ExampleJobResult>(
      EXAMPLE_QUEUE_NAME,
      async (job: Job<ExampleJobData, ExampleJobResult>) =>
        this.exampleProcessor.process(job),
      {
        connection,
        prefix: QUEUE_PREFIX,
      },
    );
    this.bindErrorLogging();

    try {
      await pingRedis(settings);
    } catch (error: unknown) {
      // Stay up so GET /health can report that Redis is unreachable.
      this.logger.error(redisErrorMessage(error));
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.closeWorker();
    await this.closeQueue();
    this.worker = undefined;
    this.queue = undefined;
    this.connection = undefined;
  }

  async enqueueExample(data: ExampleJobData): Promise<string> {
    const queue = this.requireQueue();
    let job: Job<ExampleJobData, ExampleJobResult>;
    try {
      job = await queue.add(EXAMPLE_JOB_NAME, data);
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }
    if (typeof job.id !== 'string' || job.id === '') {
      throw new Error('Example job was enqueued without an id.');
    }
    return job.id;
  }

  async waitForExampleJob(
    jobId: string,
    timeoutMs = EXAMPLE_JOB_TIMEOUT_MS,
  ): Promise<ExampleJobResult> {
    const queue = this.requireQueue();
    const connection = this.requireConnection();
    const job = await queue.getJob(jobId);
    if (job === undefined) {
      throw new Error(`Example job ${jobId} was not found.`);
    }

    const events = new QueueEvents(EXAMPLE_QUEUE_NAME, {
      connection,
      prefix: QUEUE_PREFIX,
    });
    try {
      const result: unknown = await job.waitUntilFinished(events, timeoutMs);
      return parseExampleJobResult(result);
    } finally {
      await events.close();
    }
  }

  private requireQueue(): Queue<ExampleJobData, ExampleJobResult> {
    if (this.queue === undefined) {
      throw new Error('Job runner is not started.');
    }
    return this.queue;
  }

  private requireConnection(): ConnectionOptions {
    if (this.connection === undefined) {
      throw new Error('Job runner is not started.');
    }
    return this.connection;
  }

  private bindErrorLogging(): void {
    const logConnectionError = (error: Error): void => {
      const message = redisErrorMessage(error);
      const now = Date.now();
      // Queue, worker, and the blocking connection all emit the same refusal
      // while Redis is down. Keep the first line, then repeat it occasionally.
      if (
        message === this.lastConnectionError &&
        now - this.lastConnectionErrorAt < CONNECTION_ERROR_LOG_INTERVAL_MS
      ) {
        return;
      }
      this.lastConnectionError = message;
      this.lastConnectionErrorAt = now;
      this.logger.error(message);
    };

    this.queue?.on('error', logConnectionError);
    this.worker?.on('error', logConnectionError);
    this.worker?.on('failed', (job, error) => {
      const id = job?.id ?? 'unknown';
      const detail =
        error.message.trim() === ''
          ? 'Unknown job error'
          : error.message.trim();
      this.logger.error(
        `Job ${id} on the ${EXAMPLE_QUEUE_NAME} queue failed: ${detail}`,
      );
    });
  }

  private async closeWorker(): Promise<void> {
    const worker = this.worker;
    if (worker === undefined) {
      return;
    }

    try {
      // Force the close so a down Redis cannot keep shutdown waiting.
      await worker.close(true);
    } catch (error: unknown) {
      this.logger.error(redisErrorMessage(error));
    }
  }

  private async closeQueue(): Promise<void> {
    const queue = this.queue;
    if (queue === undefined) {
      return;
    }

    try {
      await queue.close();
    } catch (error: unknown) {
      this.logger.error(redisErrorMessage(error));
    }
  }
}
