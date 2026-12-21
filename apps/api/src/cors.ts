import type { INestApplication } from '@nestjs/common';

/** Browser origin used when WEB_ORIGIN is unset. Matches the dev web port. */
export const DEFAULT_WEB_ORIGIN = 'http://localhost:3000';

const METHODS = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
] as const;

/**
 * CORS options for the household web app.
 * A request with no Origin header (curl, server-side tests) is left alone.
 * A matching Origin is reflected. Any other Origin gets no CORS header, and
 * the response itself still succeeds.
 * Credentials are allowed so the browser can store the session cookie.
 */
export interface WebCorsOptions {
  origin: (
    requestOrigin: string | undefined,
    callback: (error: Error | null, allow?: boolean) => void,
  ) => void;
  methods: readonly string[];
  allowedHeaders: readonly string[];
  credentials: boolean;
}

export function readAllowedWebOrigin(value: string | undefined): string {
  const origin =
    value === undefined || value.trim() === ''
      ? DEFAULT_WEB_ORIGIN
      : value.trim();
  return parseOrigin(origin);
}

export function webCorsOptions(webOrigin: string | undefined): WebCorsOptions {
  const allowed = readAllowedWebOrigin(webOrigin);
  return {
    credentials: true,
    methods: METHODS,
    allowedHeaders: ['Accept', 'Content-Type'],
    origin(requestOrigin, callback) {
      callback(null, requestOrigin === allowed);
    },
  };
}

export function applyWebCors(
  app: Pick<INestApplication, 'enableCors'>,
  webOrigin: string | undefined,
): void {
  app.enableCors(webCorsOptions(webOrigin));
}

function parseOrigin(origin: string): string {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error(`WEB_ORIGIN "${origin}" is not a valid URL.`);
  }

  if (url.username !== '' || url.password !== '') {
    throw new Error('WEB_ORIGIN must not include credentials.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`WEB_ORIGIN must use http or https. Received "${origin}".`);
  }
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new Error(
      `WEB_ORIGIN must be an origin without a path. Received "${origin}".`,
    );
  }
  if (url.search !== '' || url.hash !== '') {
    throw new Error(
      `WEB_ORIGIN must not include a query or hash. Received "${origin}".`,
    );
  }

  return url.origin;
}
