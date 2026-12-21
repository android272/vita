import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  Queue,
  QueueEvents,
  UnrecoverableError,
  Worker,
  type ConnectionOptions,
  type Job,
} from 'bullmq';
import { QUEUE_PREFIX } from '../jobs/example-job.js';
import { readRedisConnection } from '../jobs/redis-config.js';
import { redisErrorMessage } from '../jobs/redis-error.js';
import { pingRedis, toQueueConnection } from '../jobs/redis-ping.js';
import { EventDeliveryService } from './event-delivery.service.js';
import {
  EventJobError,
  EventPayloadError,
  EventRegistrationError,
  EventSchemaError,
} from './event-errors.js';
import {
  EVENT_JOB_ATTEMPTS,
  EVENT_JOB_BACKOFF_MS,
  EVENT_JOB_NAME,
  EVENT_QUEUE_NAME,
} from './event-types.js';
import {
  parseEventJobResult,
  type EventJobData,
  type EventJobResult,
} from './event-job-data.js';

const EVENT_JOB_TIMEOUT_MS = 10_000;
const COMPLETED_JOBS_KEPT = 100;
const CONNECTION_ERROR_LOG_INTERVAL_MS = 5_000;

@Injectable()
export class EventQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventQueueService.name);
  private connection: ConnectionOptions | undefined;
  private queue: Queue<EventJobData, EventJobResult> | undefined;
  private worker: Worker<EventJobData, EventJobResult> | undefined;
  private lastConnectionError = '';
  private lastConnectionErrorAt = 0;

  constructor(private readonly delivery: EventDeliveryService) {}

  async onModuleInit(): Promise<void> {
    const settings = readRedisConnection();
    const connection = toQueueConnection(settings, {
      connectionName: 'vita-events-worker',
    });
    this.connection = connection;

    this.queue = new Queue<EventJobData, EventJobResult>(EVENT_QUEUE_NAME, {
      connection: toQueueConnection(settings, {
        connectionName: 'vita-events',
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      }),
      prefix: QUEUE_PREFIX,
      defaultJobOptions: {
        attempts: EVENT_JOB_ATTEMPTS,
        backoff: { type: 'exponential', delay: EVENT_JOB_BACKOFF_MS },
        removeOnComplete: COMPLETED_JOBS_KEPT,
        removeOnFail: COMPLETED_JOBS_KEPT,
      },
    });
    this.worker = new Worker<EventJobData, EventJobResult>(
      EVENT_QUEUE_NAME,
      async (job: Job<EventJobData, EventJobResult>) => this.process(job),
      {
        connection,
        prefix: QUEUE_PREFIX,
        concurrency: 1,
      },
    );
    this.bindErrorLogging();

    try {
      await pingRedis(settings);
    } catch (error: unknown) {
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

  async enqueue(data: EventJobData): Promise<string> {
    const queue = this.requireQueue();
    let job: Job<EventJobData, EventJobResult>;
    try {
      job = await queue.add(EVENT_JOB_NAME, data);
    } catch (error: unknown) {
      throw new Error(redisErrorMessage(error), { cause: error });
    }
    if (typeof job.id !== 'string' || job.id === '') {
      throw new Error('Event job was enqueued without an id.');
    }
    return job.id;
  }

  async waitForEventJob(
    jobId: string,
    timeoutMs = EVENT_JOB_TIMEOUT_MS,
  ): Promise<EventJobResult> {
    const queue = this.requireQueue();
    const connection = this.requireConnection();
    const job = await queue.getJob(jobId);
    if (job === undefined) {
      throw new Error(`Event job ${jobId} was not found.`);
    }

    const events = new QueueEvents(EVENT_QUEUE_NAME, {
      connection,
      prefix: QUEUE_PREFIX,
    });
    try {
      const result: unknown = await job.waitUntilFinished(events, timeoutMs);
      return parseEventJobResult(result);
    } finally {
      await events.close();
    }
  }

  private async process(
    job: Job<EventJobData, EventJobResult>,
  ): Promise<EventJobResult> {
    if (job.name !== EVENT_JOB_NAME) {
      throw new UnrecoverableError(
        `Unknown job "${job.name}" on the ${EVENT_QUEUE_NAME} queue.`,
      );
    }
    const attempt =
      typeof job.attemptsMade === 'number' && job.attemptsMade >= 0
        ? job.attemptsMade + 1
        : 1;
    try {
      return await this.delivery.runJob(job.data, attempt);
    } catch (error: unknown) {
      // A payload or contract mismatch will fail the same way on every try.
      if (
        error instanceof EventPayloadError ||
        error instanceof EventJobError ||
        error instanceof EventSchemaError ||
        error instanceof EventRegistrationError
      ) {
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
  }

  private requireQueue(): Queue<EventJobData, EventJobResult> {
    if (this.queue === undefined) {
      throw new Error('Event queue is not started.');
    }
    return this.queue;
  }

  private requireConnection(): ConnectionOptions {
    if (this.connection === undefined) {
      throw new Error('Event queue is not started.');
    }
    return this.connection;
  }

  private bindErrorLogging(): void {
    const logConnectionError = (error: Error): void => {
      const message = redisErrorMessage(error);
      const now = Date.now();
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
        `Job ${id} on the ${EVENT_QUEUE_NAME} queue failed: ${detail}`,
      );
    });
  }

  private async closeWorker(): Promise<void> {
    const worker = this.worker;
    if (worker === undefined) {
      return;
    }
    try {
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
