export const EXAMPLE_QUEUE_NAME = 'example';
export const EXAMPLE_JOB_NAME = 'echo';
export const QUEUE_PREFIX = 'vita';

export interface ExampleJobData {
  message: string;
}

export interface ExampleJobResult {
  message: string;
}

export function runExampleJob(data: unknown): ExampleJobResult {
  if (!isExampleJobData(data)) {
    throw new Error('Example job message must be a string.');
  }

  const message = data.message.trim();
  if (message === '') {
    throw new Error('Example job message is empty.');
  }

  return { message };
}

export function parseExampleJobResult(value: unknown): ExampleJobResult {
  if (!isExampleJobResult(value)) {
    throw new Error('Example job returned an unexpected result.');
  }

  return { message: value.message };
}

function isExampleJobData(value: unknown): value is ExampleJobData {
  return (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    typeof value.message === 'string'
  );
}

function isExampleJobResult(value: unknown): value is ExampleJobResult {
  if (!isExampleJobData(value)) {
    return false;
  }

  return value.message.trim() !== '';
}
