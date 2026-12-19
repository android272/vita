import { describe, expect, it } from 'vitest';
import { createApiClient, type ApiFetch } from './api-client.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('unit system client', () => {
  it('sends a setup locale and reads the stored systems', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith('/setup')) {
        return jsonResponse(
          {
            user: {
              id: 'user-1',
              email: null,
              username: 'ada',
              displayName: 'Ada',
              role: 'ADMIN',
              active: true,
            },
            household: { id: 'home', name: 'Home' },
            membership: {
              id: 'member-1',
              userId: 'user-1',
              householdId: 'home',
              role: 'ADMIN',
            },
          },
          201,
        );
      }
      if (url.endsWith('/settings/unit-system') && init?.method === 'GET') {
        return jsonResponse({
          instanceDefault: 'IMPERIAL',
          modules: [{ id: 'recipes', override: null, effective: 'IMPERIAL' }],
        });
      }
      if (url.endsWith('/settings/unit-system') && init?.method === 'PATCH') {
        return jsonResponse({
          instanceDefault: 'METRIC',
          modules: [{ id: 'recipes', override: null, effective: 'METRIC' }],
        });
      }
      if (url.endsWith('/settings/unit-system/modules/recipes')) {
        return jsonResponse({
          id: 'recipes',
          override: null,
          instanceDefault: 'METRIC',
          effective: 'METRIC',
        });
      }
      return jsonResponse({ message: 'no' }, 500);
    };

    const client = createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: fetchImpl,
    });

    await client.setup({
      displayName: 'Ada',
      householdName: 'Home',
      username: 'ada',
      locale: 'en-US',
    });
    expect(String(calls[0]?.init?.body)).toContain('"locale":"en-US"');
    expect(String(calls[0]?.init?.body)).not.toContain('unitSystem');

    const settings = await client.getUnitSystem();
    expect(settings.instanceDefault).toBe('IMPERIAL');
    expect(settings.defaults).toEqual({
      volume: 'IMPERIAL',
      weight: 'IMPERIAL',
      length: 'IMPERIAL',
    });
    expect(settings.modules[0]).toEqual({
      id: 'recipes',
      override: null,
      effective: 'IMPERIAL',
      overrides: { volume: null, weight: null, length: null },
      effectiveSystems: {
        volume: 'IMPERIAL',
        weight: 'IMPERIAL',
        length: 'IMPERIAL',
      },
    });

    const updated = await client.setInstanceUnitSystem('METRIC');
    expect(updated.instanceDefault).toBe('METRIC');
    expect(String(calls[2]?.init?.body)).toBe('{"unitSystem":"METRIC"}');

    const cleared = await client.setModuleUnitSystem('recipes', null);
    expect(cleared.override).toBeNull();
    expect(cleared.effective).toBe('METRIC');
    expect(cleared.defaults).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'METRIC',
    });
    expect(String(calls[3]?.init?.body)).toBe('{"unitSystem":null}');

    const hybridFetch: ApiFetch = async () =>
      jsonResponse({
        instanceDefault: 'IMPERIAL',
        defaults: {
          volume: 'IMPERIAL',
          weight: 'METRIC',
          length: 'IMPERIAL',
        },
        modules: [
          {
            id: 'recipes',
            override: null,
            effective: 'METRIC',
            overrides: { volume: 'METRIC', weight: null, length: null },
            effectiveSystems: {
              volume: 'METRIC',
              weight: 'METRIC',
              length: 'IMPERIAL',
            },
          },
        ],
      });
    const hybrid = await createApiClient({
      baseUrl: 'http://localhost:3001',
      fetch: hybridFetch,
    }).getUnitSystem();
    expect(hybrid.defaults.weight).toBe('METRIC');
    expect(hybrid.modules[0]?.effectiveSystems).toEqual({
      volume: 'METRIC',
      weight: 'METRIC',
      length: 'IMPERIAL',
    });
    expect(hybrid.modules[0]?.overrides.volume).toBe('METRIC');
  });

  it('rejects a unit system that is not IMPERIAL or METRIC', async () => {
    const fetchImpl: ApiFetch = async () =>
      jsonResponse({
        instanceDefault: 'imperial',
        modules: [],
      });
    await expect(
      createApiClient({
        baseUrl: 'http://localhost:3001',
        fetch: fetchImpl,
      }).getUnitSystem(),
    ).rejects.toThrow(/IMPERIAL or METRIC/);
  });
});
