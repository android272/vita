import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  EXAMPLE_JOB_NAME,
  EXAMPLE_QUEUE_NAME,
  type ExampleJobData,
  type ExampleJobResult,
  runExampleJob,
} from './example-job.js';

@Injectable()
export class ExampleProcessor {
  process(job: Job<ExampleJobData, ExampleJobResult>): ExampleJobResult {
    if (job.name !== EXAMPLE_JOB_NAME) {
      throw new Error(
        `Unknown job "${job.name}" on the ${EXAMPLE_QUEUE_NAME} queue.`,
      );
    }

    return runExampleJob(job.data);
  }
}
