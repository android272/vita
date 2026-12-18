import { describe, expect, it } from 'vitest';
import type { ModuleSummary } from '@vita/types';
import {
  ApiClientError,
  createApiClient,
  isAbortError,
  type ApiFetch,
} from './api-client.js';

const recipes: ModuleSummary = {
  id: 'recipes',
  name: 'Recipes',
  description: 'Cook from foods stored in Vita.',
  version: '0.1.0',
  permissions: ['recipes:read', 'recipes:write'],
  enabled: true,
};

const sample: ModuleSummary = {
  id: 'sample',
  name: 'Sample',
  description: 'Reference module.',
  version: '0.0.0',
  permissions: ['sample:read'],
  enabled: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createApiClient', () => {
  it('returns every module, including ones that are turned off', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return jsonResponse([recipes, sample]);
    };

    const modules = await createApiClient({
      baseUrl: 'http://localhost:3001/',
      fetch: fetchImpl,
    }).listModules();

    expect(modules).toEqual([recipes, sample]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('http://localhost:3001/modules');
    expect(calls[0]?.init?.method).toBe('GET');
    expect(calls[0]?.init?.cache).toBe('no-store');
    expect(calls[0]?.init?.credentials).toBe('include');
    expect(calls[0]?.init?.headers).toEqual({ Accept: 'application/json' });
  });

  it('preserves list order from the API', async () => {
    const fetchImpl: ApiFetch = async () => jsonResponse([sample, recipes]);
    const modules = await createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    }).listModules();

    expect(modules.map((module) => module.id)).toEqual(['sample', 'recipes']);
  });

  it('throws ApiClientError when the network fails and keeps the cause', async () => {
    const cause = new TypeError('connect ECONNREFUSED');
    const fetchImpl: ApiFetch = async () => {
      throw cause;
    };

    const error = await createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    })
      .listModules()
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({
      status: null,
      url: 'http://localhost:3001/modules',
      cause,
    });
    expect((error as ApiClientError).message).toMatch(/Could not reach/);
  });

  it('includes the API error message and redacts connection strings', async () => {
    const fetchImpl: ApiFetch = async () =>
      jsonResponse(
        {
          statusCode: 503,
          message:
            'Module registry could not read enabled state: connect postgresql://vita:vita@postgres:5432/vita',
        },
        503,
      );

    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: fetchImpl,
      }).listModules(),
    ).rejects.toThrow(
      /GET \/modules failed \(503\): Module registry could not read enabled state: connect postgresql:\/\/\*\*\*/,
    );
  });

  it('throws when the body is not a JSON list', async () => {
    const fetchImpl: ApiFetch = async () =>
      new Response('<html></html>', { status: 200 });

    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: fetchImpl,
      }).listModules(),
    ).rejects.toThrow(/not JSON/);
  });

  it('throws when a module is missing enabled or repeats an id', async () => {
    const missingEnabled: ApiFetch = async () =>
      jsonResponse([{ ...recipes, enabled: 'yes' }]);
    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: missingEnabled,
      }).listModules(),
    ).rejects.toThrow(/enabled must be a boolean/);

    const duplicate: ApiFetch = async () => jsonResponse([recipes, recipes]);
    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: duplicate,
      }).listModules(),
    ).rejects.toThrow(/more than once/);
  });

  it('rethrows an abort without wrapping it as a failed request', async () => {
    const fetchImpl: ApiFetch = async () => {
      throw new DOMException('The operation was aborted.', 'AbortError');
    };

    const error = await createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    })
      .listModules()
      .catch((caught: unknown) => caught);

    expect(isAbortError(error)).toBe(true);
    expect(error).not.toBeInstanceOf(ApiClientError);
  });

  it('rejects a base URL that embeds a password', () => {
    expect(() =>
      createApiClient({ baseUrl: 'http://vita:secret@localhost:3001' }),
    ).toThrow(/credentials/);
  });

  it('logs in with the session cookie and rejects a password field', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const profile = {
      user: {
        id: 'user-1',
        email: 'ada@example.com',
        username: null,
        displayName: 'Ada',
        role: 'ADMIN',
        active: true,
      },
      activeHousehold: { id: 'home', name: 'Home' },
      householdRole: 'MEMBER',
      memberships: [
        {
          id: 'member-1',
          userId: 'user-1',
          householdId: 'home',
          role: 'MEMBER',
        },
      ],
    };
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      const body = init?.body === undefined ? '' : String(init.body);
      if (body.includes('passwordHash')) {
        return jsonResponse({ ...profile, passwordHash: 'secret-hash' }, 200);
      }
      return jsonResponse(profile);
    };

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    });
    const loggedIn = await client.login({
      identifier: 'ada@example.com',
      password: 'super-secret-zebra',
    });

    expect(loggedIn.user.role).toBe('ADMIN');
    expect(loggedIn.householdRole).toBe('MEMBER');
    expect(loggedIn).not.toHaveProperty('passwordHash');
    expect(calls[0]?.url).toBe('http://localhost:3001/auth/login');
    expect(calls[0]?.init?.credentials).toBe('include');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(String(calls[0]?.init?.body)).toContain('super-secret-zebra');
    expect(String(calls[0]?.init?.body)).not.toContain('passwordHash');

    await expect(
      client.login({
        identifier: 'ada@example.com',
        password: 'passwordHash',
      }),
    ).rejects.toThrow(/password field/);
  });
});
