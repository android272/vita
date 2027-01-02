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
import type { CnfBulkImportResult } from '../nutrition/cnf/cnf-bulk-import.service.js';
import type { UsdaBulkImportResult } from '../nutrition/usda-bulk-import.service.js';
import { QUEUE_PREFIX } from './example-job.js';
import { readRedisConnection } from './redis-config.js';
import { redisErrorMessage } from './redis-error.js';
import { toQueueConnection } from './redis-ping.js';
import { ReferenceImportProcessor } from './reference-import.processor.js';
import {
  CNF_ACQUIRE_JOB_NAME,
  CNF_IMPORT_JOB_NAME,
  USDA_ACQUIRE_JOB_NAME,
  USDA_IMPORT_JOB_NAME,
  REFERENCE_IMPORT_QUEUE_NAME,
  UsdaImportJobNotFoundError,
  UsdaImportUnavailableError,
  parseCnfAcquireJobData,
  parseCnfImportJobData,
  parseNutritionQueueImportResult,
  parseUsdaAcquireJobData,
  parseUsdaBulkImportResult,
  parseUsdaImportJobData,
  parseUsdaImportProgress,
  type CnfAcquireJobData,
  type CnfImportJobData,
  type NutritionQueueImportResult,
  type UsdaAcquireJobData,
  type UsdaImportJobData,
  type UsdaQueueJobData,
} from './reference-import-job.js';

type NutritionQueueResult = UsdaBulkImportResult | CnfBulkImportResult;

const COMPLETED_JOBS_KEPT = 100;
const CONNECTION_ERROR_LOG_INTERVAL_MS = 5_000;
const DEFAULT_WAIT_MS = 120_000;

export interface UsdaImportJobStatus {
  jobId: string;
  state: string;
  progress: ReturnType<typeof parseUsdaImportProgress>;
  result: UsdaBulkImportResult | NutritionQueueImportResult | null;
  error: string | null;
}

export interface UsdaListedJob {
  jobId: string;
  name: string;
  state: string;
  data: UsdaQueueJobData;
  progress: ReturnType<typeof parseUsdaImportProgress>;
  result: NutritionQueueImportResult | null;
  error: string | null;
}

@Injectable()
export class ReferenceImportQueueService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ReferenceImportQueueService.name);
  private connection: ConnectionOptions | undefined;
  private queue: Queue<UsdaQueueJobData, NutritionQueueResult> | undefined;
  private worker: Worker<UsdaQueueJobData, NutritionQueueResult> | undefined;
  private lastConnectionError = '';
  private lastConnectionErrorAt = 0;

  constructor(private readonly processor: ReferenceImportProcessor) {}

  async onModuleInit(): Promise<void> {
    const settings = readRedisConnection();
    const connection = toQueueConnection(settings, {
      connectionName: 'vita-usda-import',
    });
    this.connection = connection;
    this.queue = new Queue<UsdaQueueJobData, NutritionQueueResult>(
      REFERENCE_IMPORT_QUEUE_NAME,
      {
        connection: toQueueConnection(settings, {
          connectionName: 'vita-usda-import',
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
    this.worker = new Worker<UsdaQueueJobData, NutritionQueueResult>(
      REFERENCE_IMPORT_QUEUE_NAME,
      async (job) => this.processor.process(job),
      {
        connection,
        prefix: QUEUE_PREFIX,
        concurrency: 1,
      },
    );
    this.bindErrorLogging();
  }

  async onModuleDestroy(): Promise<void> {
    await this.closeWorker();
    await this.closeQueue();
    this.worker = undefined;
    this.queue = undefined;
    this.connection = undefined;
  }

  async enqueue(data: UsdaImportJobData): Promise<string> {
    const payload = parseUsdaImportJobData(data);
    const queue = this.requireQueue();
    let job: Job<UsdaQueueJobData, NutritionQueueResult>;
    try {
      job = await queue.add(USDA_IMPORT_JOB_NAME, payload);
    } catch (error: unknown) {
      throw new UsdaImportUnavailableError(redisErrorMessage(error));
    }
    if (typeof job.id !== 'string' || job.id === '') {
      throw new UsdaImportUnavailableError(
        'USDA import job was enqueued without an id.',
      );
    }
    this.logger.log(`Queued USDA import job ${job.id}.`);
    return job.id;
  }

  async enqueueAcquire(data: UsdaAcquireJobData): Promise<string> {
    const payload = parseUsdaAcquireJobData(data);
    const queue = this.requireQueue();
    let job: Job<UsdaQueueJobData, NutritionQueueResult>;
    try {
      job = await queue.add(USDA_ACQUIRE_JOB_NAME, payload);
    } catch (error: unknown) {
      throw new UsdaImportUnavailableError(redisErrorMessage(error));
    }
    if (typeof job.id !== 'string' || job.id === '') {
      throw new UsdaImportUnavailableError(
        'USDA import job was enqueued without an id.',
      );
    }
    this.logger.log(`Queued USDA acquire job ${job.id}.`);
    return job.id;
  }

  async enqueueCnf(data: CnfImportJobData): Promise<string> {
    const payload = parseCnfImportJobData(data);
    const queue = this.requireQueue();
    let job: Job<UsdaQueueJobData, NutritionQueueResult>;
    try {
      job = await queue.add(CNF_IMPORT_JOB_NAME, payload);
    } catch (error: unknown) {
      throw new UsdaImportUnavailableError(redisErrorMessage(error));
    }
    if (typeof job.id !== 'string' || job.id === '') {
      throw new UsdaImportUnavailableError(
        'CNF import job was enqueued without an id.',
      );
    }
    this.logger.log(`Queued CNF import job ${job.id}.`);
    return job.id;
  }

  async enqueueCnfAcquire(data: CnfAcquireJobData): Promise<string> {
    const payload = parseCnfAcquireJobData(data);
    const queue = this.requireQueue();
    let job: Job<UsdaQueueJobData, NutritionQueueResult>;
    try {
      job = await queue.add(CNF_ACQUIRE_JOB_NAME, payload);
    } catch (error: unknown) {
      throw new UsdaImportUnavailableError(redisErrorMessage(error));
    }
    if (typeof job.id !== 'string' || job.id === '') {
      throw new UsdaImportUnavailableError(
        'CNF import job was enqueued without an id.',
      );
    }
    this.logger.log(`Queued CNF acquire job ${job.id}.`);
    return job.id;
  }

  async hasActiveWork(): Promise<boolean> {
    const jobs = await this.listJobs();
    return jobs.some(
      (job) =>
        job.state === 'waiting' ||
        job.state === 'active' ||
        job.state === 'delayed' ||
        job.state === 'waiting-children',
    );
  }

  async listJobs(): Promise<UsdaListedJob[]> {
    const queue = this.requireQueue();
    let jobs: Job<UsdaQueueJobData, NutritionQueueResult>[];
    try {
      jobs = await queue.getJobs(
        [
          'waiting',
          'active',
          'delayed',
          'completed',
          'failed',
          'waiting-children',
        ],
        0,
        99,
      );
    } catch (error: unknown) {
      throw new UsdaImportUnavailableError(redisErrorMessage(error));
    }
    const listed: UsdaListedJob[] = [];
    for (const job of jobs) {
      if (typeof job.id !== 'string' || job.id === '') {
        continue;
      }
      listed.push(await this.toListedJob(job));
    }
    return listed;
  }

  async getStatus(jobId: string): Promise<UsdaImportJobStatus> {
    const queue = this.requireQueue();
    let job: Job<UsdaQueueJobData, NutritionQueueResult> | undefined;
    try {
      job = await queue.getJob(jobId);
    } catch (error: unknown) {
      throw new UsdaImportUnavailableError(redisErrorMessage(error));
    }
    if (job === undefined) {
      throw new UsdaImportJobNotFoundError(jobId);
    }
    const state = await job.getState();
    let result: UsdaBulkImportResult | NutritionQueueImportResult | null = null;
    let error: string | null = null;
    if (state === 'completed') {
      try {
        result = isCnfJobName(job.name)
          ? parseNutritionQueueImportResult(job.returnvalue)
          : parseUsdaBulkImportResult(job.returnvalue);
      } catch (parseError: unknown) {
        error =
          parseError instanceof Error
            ? parseError.message
            : 'Nutrition import job returned an unexpected result.';
      }
    }
    if (state === 'failed') {
      const reason = job.failedReason.trim();
      error =
        reason === ''
          ? isCnfJobName(job.name)
            ? 'CNF import failed.'
            : 'USDA import failed.'
          : reason;
    }
    return {
      jobId,
      state,
      progress: parseUsdaImportProgress(job.progress),
      result,
      error,
    };
  }

  async waitForJob(
    jobId: string,
    timeoutMs = DEFAULT_WAIT_MS,
  ): Promise<UsdaBulkImportResult> {
    const queue = this.requireQueue();
    const connection = this.requireConnection();
    const job = await queue.getJob(jobId);
    if (job === undefined) {
      throw new UsdaImportJobNotFoundError(jobId);
    }
    const events = new QueueEvents(REFERENCE_IMPORT_QUEUE_NAME, {
      connection,
      prefix: QUEUE_PREFIX,
    });
    try {
      const result: unknown = await job.waitUntilFinished(events, timeoutMs);
      return parseUsdaBulkImportResult(result);
    } finally {
      await events.close();
    }
  }

  async waitForCnfJob(
    jobId: string,
    timeoutMs = DEFAULT_WAIT_MS,
  ): Promise<NutritionQueueImportResult> {
    const queue = this.requireQueue();
    const connection = this.requireConnection();
    const job = await queue.getJob(jobId);
    if (job === undefined) {
      throw new UsdaImportJobNotFoundError(jobId);
    }
    const events = new QueueEvents(REFERENCE_IMPORT_QUEUE_NAME, {
      connection,
      prefix: QUEUE_PREFIX,
    });
    try {
      const result: unknown = await job.waitUntilFinished(events, timeoutMs);
      return parseNutritionQueueImportResult(result);
    } finally {
      await events.close();
    }
  }

  private async toListedJob(
    job: Job<UsdaQueueJobData, NutritionQueueResult>,
  ): Promise<UsdaListedJob> {
    const jobId = job.id ?? '';
    const state = await job.getState();
    let result: NutritionQueueImportResult | null = null;
    let error: string | null = null;
    if (state === 'completed') {
      try {
        result = parseNutritionQueueImportResult(job.returnvalue);
      } catch (parseError: unknown) {
        error =
          parseError instanceof Error
            ? parseError.message
            : 'Nutrition import job returned an unexpected result.';
      }
    }
    if (state === 'failed') {
      const reason = job.failedReason.trim();
      error =
        reason === ''
          ? isCnfJobName(job.name)
            ? 'CNF import failed.'
            : 'USDA import failed.'
          : reason;
    }
    const data = parseListedJobData(job.name, job.data);
    return {
      jobId,
      name: job.name,
      state,
      data,
      progress: parseUsdaImportProgress(job.progress),
      result,
      error,
    };
  }

  private requireQueue(): Queue<UsdaQueueJobData, NutritionQueueResult> {
    if (this.queue === undefined) {
      throw new UsdaImportUnavailableError(
        'USDA import job runner is not started.',
      );
    }
    return this.queue;
  }

  private requireConnection(): ConnectionOptions {
    if (this.connection === undefined) {
      throw new UsdaImportUnavailableError(
        'USDA import job runner is not started.',
      );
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
        `Job ${id} on the ${REFERENCE_IMPORT_QUEUE_NAME} queue failed: ${detail}`,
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

function isCnfJobName(name: string): boolean {
  return name === CNF_IMPORT_JOB_NAME || name === CNF_ACQUIRE_JOB_NAME;
}

function parseListedJobData(name: string, data: unknown): UsdaQueueJobData {
  if (name === USDA_ACQUIRE_JOB_NAME) {
    return parseUsdaAcquireJobData(data);
  }
  if (name === CNF_ACQUIRE_JOB_NAME) {
    return parseCnfAcquireJobData(data);
  }
  if (name === CNF_IMPORT_JOB_NAME) {
    return parseCnfImportJobData(data);
  }
  return parseUsdaImportJobData(data);
}
