import { describe, expect, it } from 'vitest';
import type { ApiFetch } from './api-client.js';
import { ApiClientError, createApiClient } from './api-client.js';

const locationId = '11111111-1111-4111-8111-111111111111';
const childId = '22222222-2222-4222-8222-222222222222';
const itemId = '33333333-3333-4333-8333-333333333333';
const foodId = '44444444-4444-4444-8444-444444444444';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function location(
  id: string,
  name: string,
  parentId: string | null,
  sortOrder: number,
) {
  return {
    id,
    householdId: 'home',
    name,
    sortOrder,
    parentId,
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: itemId,
    householdId: 'home',
    locationId,
    locationName: 'Fridge',
    foodId,
    name: 'Milk',
    nameKey: 'milk',
    groupKey: `food:${foodId}`,
    quantity: '1',
    unit: 'cup',
    expiresAt: '2026-12-24',
    lowStockThreshold: '2',
    categories: ['food'],
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

describe('pantry API client', () => {
  it('loads food items and nested locations', async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      if (url.endsWith('/pantry/locations')) {
        const parent = location(locationId, 'Garage', null, 0);
        const child = location(childId, 'Chest Freezer', locationId, 1);
        return jsonResponse({
          locations: [parent, child],
          tree: [{ ...parent, children: [{ ...child, children: [] }] }],
        });
      }
      return jsonResponse({
        items: [item()],
        rollups: [
          {
            groupKey: `food:${foodId}`,
            foodId,
            name: 'Milk',
            nameKey: 'milk',
            categories: ['food'],
            compatible: false,
            totalQuantity: null,
            unit: null,
            lowStock: null,
            locations: [
              {
                itemId,
                locationId,
                locationName: 'Fridge',
                quantity: '1',
                unit: 'cup',
                quantityInTotalUnit: null,
              },
            ],
          },
        ],
      });
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });

    const items = await client.listPantryItems({ category: 'food' });
    const locations = await client.listPantryLocations();

    expect(calls[0]?.url).toBe(
      'http://127.0.0.1:3001/pantry/items?category=food',
    );
    expect(items.items[0]?.name).toBe('Milk');
    expect(items.rollups[0]?.compatible).toBe(false);
    expect(locations.tree[0]?.name).toBe('Garage');
    expect(locations.tree[0]?.children[0]?.name).toBe('Chest Freezer');
  });

  it('sends consume and location move bodies, and surfaces stock errors', async () => {
    const bodies: { url: string; body: string }[] = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      const url = String(input);
      const body = typeof init?.body === 'string' ? init.body : '';
      bodies.push({ url, body });
      if (body.includes('"unit":"each"')) {
        return jsonResponse(
          {
            message:
              'Cannot consume each from Fridge because that stock is stored in cup, which is not a compatible unit.',
          },
          400,
        );
      }
      if (body.includes('"quantity":"9"')) {
        return jsonResponse(
          {
            message:
              'Not enough stock. That would take the quantity below zero.',
          },
          400,
        );
      }
      if (url.endsWith('/consume')) {
        return jsonResponse({
          groupKey: `food:${foodId}`,
          foodId,
          name: 'Milk',
          requestedQuantity: '1',
          requestedUnit: 'cup',
          drawn: [
            {
              itemId,
              locationId,
              locationName: 'Fridge',
              quantity: '1',
              unit: 'cup',
              requestedQuantity: '1',
              requestedUnit: 'cup',
            },
          ],
          items: [item({ quantity: '0' })],
        });
      }
      if (init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ message: 'Unexpected pantry request.' }, 500);
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });

    const consumed = await client.consumePantryItem(itemId, {
      quantity: '1',
      unit: 'cup',
    });
    expect(consumed.drawn[0]?.locationName).toBe('Fridge');
    expect(JSON.parse(bodies[0]?.body ?? '{}')).toEqual({
      quantity: '1',
      unit: 'cup',
    });

    await expect(
      client.consumePantry({ quantity: '1', unit: 'each', name: 'Milk' }),
    ).rejects.toThrow(/not a compatible unit/);

    await client.deletePantryLocation(locationId, {
      moveToLocationId: childId,
    });
    expect(bodies[2]?.url).toBe(
      `http://127.0.0.1:3001/pantry/locations/${locationId}`,
    );
    expect(JSON.parse(bodies[2]?.body ?? '{}')).toEqual({
      moveToLocationId: childId,
    });

    await expect(
      client.consumePantryItem(itemId, { quantity: '9', unit: 'cup' }),
    ).rejects.toThrow(/below zero/);
  });

  it('rejects a pantry id that is not a UUID before calling the API', async () => {
    const fetchImpl: ApiFetch = async () => {
      throw new Error('The API should not be called.');
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });
    await expect(client.deletePantryItem('fridge')).rejects.toBeInstanceOf(
      ApiClientError,
    );
  });
});
