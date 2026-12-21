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

  it('runs setup and user admin calls without inventing a password', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const user = {
      id: 'user-1',
      email: 'ada@example.com',
      username: 'ada',
      displayName: 'Ada',
      role: 'ADMIN',
      active: true,
    };
    const membership = {
      id: 'member-1',
      userId: 'user-1',
      householdId: 'home',
      role: 'ADMIN',
    };
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      const url = String(input);
      if (url.endsWith('/setup/status')) {
        return jsonResponse({ complete: false });
      }
      if (url.endsWith('/setup')) {
        return jsonResponse(
          {
            user,
            household: { id: 'home', name: 'Home' },
            membership,
            password: 'generated-once-value',
          },
          201,
        );
      }
      if (url.endsWith('/users') && init?.method === 'GET') {
        return jsonResponse([user]);
      }
      if (url.endsWith('/users') && init?.method === 'POST') {
        return jsonResponse(
          {
            user: { ...user, role: 'MEMBER', displayName: 'Sam' },
            membership: { ...membership, role: 'MEMBER' },
          },
          201,
        );
      }
      return jsonResponse({ message: 'no' }, 500);
    };

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    });

    await expect(client.setupStatus()).resolves.toEqual({ complete: false });
    const setup = await client.setup({
      displayName: 'Ada',
      householdName: 'Home',
      username: 'ada',
    });
    expect(setup.password).toBe('generated-once-value');
    expect(setup.user.role).toBe('ADMIN');
    expect(setup.membership.role).toBe('ADMIN');
    const setupBody = String(calls[1]?.init?.body);
    expect(setupBody).not.toContain('password');
    expect(setupBody).not.toContain('changeme');

    const created = await client.createUser({
      displayName: 'Sam',
      role: 'MEMBER',
      username: 'sam',
      password: 'correct-horse-battery',
    });
    expect(created.password).toBeUndefined();
    expect(created.user).not.toHaveProperty('passwordHash');
    expect(String(calls[2]?.init?.body)).toContain('correct-horse-battery');
    expect(String(calls[2]?.init?.body)).not.toContain('passwordHash');

    await expect(client.listUsers()).resolves.toEqual([user]);
  });

  it('rejects an account payload that includes a password hash', async () => {
    const fetchImpl: ApiFetch = async () =>
      jsonResponse([
        {
          id: 'user-1',
          email: null,
          username: 'ada',
          displayName: 'Ada',
          role: 'ADMIN',
          active: true,
          passwordHash: 'secret-hash',
        },
      ]);

    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: fetchImpl,
      }).listUsers(),
    ).rejects.toThrow(/password hash/);
  });

  it('enables a module with the exact enabled body', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return jsonResponse({ ...sample, enabled: true });
    };

    const updated = await createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    }).setModuleEnabled('sample', true);

    expect(updated.enabled).toBe(true);
    expect(updated.id).toBe('sample');
    expect(calls[0]?.url).toBe('http://localhost:3001/modules/sample');
    expect(calls[0]?.init?.method).toBe('PATCH');
    expect(calls[0]?.init?.credentials).toBe('include');
    expect(calls[0]?.init?.body).toBe('{"enabled":true}');
  });

  it('reports a module toggle failure and rejects a bad id', async () => {
    const fetchImpl: ApiFetch = async () =>
      jsonResponse({ message: 'Admin role is required.' }, 403);

    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: fetchImpl,
      }).setModuleEnabled('sample', false),
    ).rejects.toThrow(
      /PATCH \/modules\/:id failed \(403\): Admin role is required/,
    );

    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: fetchImpl,
      }).setModuleEnabled('Not A Module', true),
    ).rejects.toThrow(/lowercase kebab-case/);
  });

  it('creates a custom food and rejects a food id that is not a UUID', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const food = {
      id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      householdId: '11111111-2222-4333-8444-555555555555',
      name: 'White vinegar',
      description: null,
      source: 'USER',
      sourceId: 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      category: 'cleaning supplies',
      brand: null,
      createdById: 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      nutrients: [],
      portions: [],
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    };
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return jsonResponse(food, 201);
    };
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    });

    const created = await client.createFood({
      name: 'White vinegar',
      category: 'cleaning supplies',
    });

    expect(created).toEqual(food);
    expect(created.nutrients).toEqual([]);
    expect(calls[0]?.url).toBe('http://localhost:3001/foods');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.credentials).toBe('include');
    expect(calls[0]?.init?.body).toBe(
      '{"name":"White vinegar","category":"cleaning supplies"}',
    );
    await expect(client.getFood('not-a-uuid')).rejects.toThrow(
      /must be a UUID/,
    );

    const page = {
      query: 'vinegar',
      source: 'USER',
      limit: 20,
      offset: 0,
      total: 1,
      foods: [{ ...food, name: 'White vinegar' }],
    };
    calls.length = 0;
    const searchFetch: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      return jsonResponse(page);
    };
    const searchClient = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: searchFetch,
    });
    await expect(
      searchClient.searchFoods({
        q: 'vinegar',
        source: 'USER',
        limit: 20,
      }),
    ).resolves.toEqual(page);
    expect(calls[0]?.url).toBe(
      'http://localhost:3001/foods?q=vinegar&source=USER&limit=20',
    );
    expect(calls[0]?.init?.method).toBe('GET');
  });
});

describe('settings values', () => {
  it('reads and writes core.theme without a scope', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      const method = init?.method ?? 'GET';
      if (method === 'PUT') {
        return jsonResponse({
          key: 'core.theme',
          value: 'dark',
          source: 'user',
          declaredScope: 'user',
        });
      }
      return jsonResponse({
        key: 'core.theme',
        value: 'system',
        source: 'default',
        declaredScope: 'user',
      });
    };
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    });

    await expect(client.getSetting('core.theme')).resolves.toEqual({
      key: 'core.theme',
      value: 'system',
      source: 'default',
      declaredScope: 'user',
    });
    await expect(
      client.setSetting('core.theme', 'dark'),
    ).resolves.toMatchObject({ value: 'dark', source: 'user' });
    expect(calls[0]?.url).toBe(
      'http://localhost:3001/settings/values/core.theme',
    );
    expect(calls[0]?.init?.method).toBe('GET');
    expect(calls[1]?.init?.method).toBe('PUT');
    expect(calls[1]?.init?.body).toBe('{"value":"dark"}');
    expect(String(calls[1]?.init?.body)).not.toContain('scope');
  });

  it('rejects a bad setting key and a body that is not a resolved setting', async () => {
    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: async () => jsonResponse({ value: 'dark' }),
    });
    await expect(client.getSetting('theme')).rejects.toThrow(/Setting key/);
    await expect(client.getSetting('core.theme')).rejects.toThrow(
      /must be an object|must be a non-empty string|must include a value/,
    );
  });
});
