const API_BASE_URL_ENV = 'NEXT_PUBLIC_API_URL';

/** Read the API base URL from an environment map. Callers pass the process environment or a test double. */
export function readApiBaseUrl(
  env: Record<string, string | undefined>,
): string {
  const value = env[API_BASE_URL_ENV];
  if (value === undefined || value.trim() === '') {
    throw new Error(
      'NEXT_PUBLIC_API_URL is not set. Set it to the Vita API base URL.',
    );
  }
  return normalizeApiBaseUrl(value);
}

/** Accept an http(s) base URL and drop a trailing slash. Reject credentials. */
export function normalizeApiBaseUrl(value: string): string {
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new Error('API base URL is empty.');
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`API base URL "${trimmed}" is not a valid URL.`);
  }

  if (url.username !== '' || url.password !== '') {
    throw new Error('API base URL must not include credentials.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(
      `API base URL must use http or https. Received "${trimmed}".`,
    );
  }
  if (url.search !== '' || url.hash !== '') {
    throw new Error('API base URL must not include a query or hash.');
  }

  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path}`;
}
