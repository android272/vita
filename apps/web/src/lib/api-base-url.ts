import { readApiBaseUrl } from '@vita/core';

const API_BASE_URL_ENV = 'NEXT_PUBLIC_API_URL';

/**
 * API URL for this request.
 * The name is read with a variable so Next does not inline NEXT_PUBLIC_API_URL
 * at build time. The shell then calls that URL from the browser.
 */
export function readWebApiBaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  return readApiBaseUrl({
    NEXT_PUBLIC_API_URL: env[API_BASE_URL_ENV],
  });
}
