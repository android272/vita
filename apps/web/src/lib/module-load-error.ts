import { ApiClientError } from '@vita/core';

export function moduleLoadErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError && error.message.trim() !== '') {
    return error.message;
  }
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return 'Could not load modules.';
}
