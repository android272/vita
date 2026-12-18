export class ApiClientError extends Error {
  readonly status: number | null;
  readonly url: string;

  constructor(
    message: string,
    options: { status: number | null; url: string; cause?: unknown },
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = 'ApiClientError';
    this.status = options.status;
    this.url = options.url;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}
