import { readWebApiBaseUrl } from '../../../../lib/api-base-url';

const FILE_KINDS = new Set(['content', 'thumbnail']);

/**
 * Same-origin proxy for Core file bytes.
 * Photo URLs from the API are `/files/:id/content` and `/files/:id/thumbnail`.
 * The browser loads those as images on the web origin, so this route forwards
 * the session cookie to the API. Uploads still go to the API directly.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string; kind: string }> },
): Promise<Response> {
  const { assetId, kind } = await context.params;
  if (!FILE_KINDS.has(kind)) {
    return new Response('Not found.', { status: 404 });
  }

  let apiBaseUrl: string;
  try {
    apiBaseUrl = readWebApiBaseUrl();
  } catch {
    return new Response('API base URL is not configured.', { status: 500 });
  }

  const headers = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie !== null && cookie !== '') {
    headers.set('cookie', cookie);
  }
  headers.set('accept', request.headers.get('accept') ?? '*/*');

  let upstream: Response;
  try {
    upstream = await fetch(
      `${apiBaseUrl}/files/${encodeURIComponent(assetId)}/${kind}`,
      {
        method: 'GET',
        headers,
        cache: 'no-store',
        redirect: 'manual',
      },
    );
  } catch {
    return new Response('Could not reach the Vita API.', { status: 502 });
  }

  const responseHeaders = new Headers();
  const contentType = upstream.headers.get('content-type');
  if (contentType !== null) {
    responseHeaders.set('content-type', contentType);
  }
  const cacheControl = upstream.headers.get('cache-control');
  if (cacheControl !== null) {
    responseHeaders.set('cache-control', cacheControl);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
