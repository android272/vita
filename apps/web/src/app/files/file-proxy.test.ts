import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './[assetId]/[kind]/route';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('file proxy', () => {
  it('forwards the session cookie to the API file route', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://127.0.0.1:3001');
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => {
        return new Response('png-bytes', {
          status: 200,
          headers: { 'content-type': 'image/png' },
        });
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await GET(
      {
        headers: new Headers({
          cookie: 'vita_session=abc',
          accept: 'image/*',
        }),
      } as Request,
      {
        params: Promise.resolve({ assetId: 'asset-1', kind: 'thumbnail' }),
      },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(await response.text()).toBe('png-bytes');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:3001/files/asset-1/thumbnail',
      expect.objectContaining({
        method: 'GET',
        cache: 'no-store',
      }),
    );
    const init = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get('cookie')).toBe('vita_session=abc');
  });

  it('rejects an unknown file kind', async () => {
    const response = await GET(
      new Request('http://localhost:3000/files/asset-1/meta'),
      { params: Promise.resolve({ assetId: 'asset-1', kind: 'meta' }) },
    );
    expect(response.status).toBe(404);
  });
});
