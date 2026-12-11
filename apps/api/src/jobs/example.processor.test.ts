import type { Job } from 'bullmq';
import { describe, expect, it } from 'vitest';
import { ExampleProcessor } from './example.processor.js';
import {
  EXAMPLE_JOB_NAME,
  type ExampleJobData,
  type ExampleJobResult,
} from './example-job.js';

describe('ExampleProcessor', () => {
  const processor = new ExampleProcessor();

  it('echoes the example job message', () => {
    expect(processor.process(job(EXAMPLE_JOB_NAME, ' pantry '))).toEqual({
      message: 'pantry',
    });
  });

  it('fails an unknown job name', () => {
    expect(() => processor.process(job('import-usda', 'nope'))).toThrow(
      /Unknown job "import-usda" on the example queue/,
    );
  });
});

function job(
  name: string,
  message: string,
): Job<ExampleJobData, ExampleJobResult> {
  return {
    name,
    data: { message },
  } as Job<ExampleJobData, ExampleJobResult>;
}
