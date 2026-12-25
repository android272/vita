import { describe, expect, it } from 'vitest';
import type { ApiFetch } from './api-client.js';
import { createApiClient } from './api-client.js';

const LIST = '11111111-1111-4111-8111-111111111111';
const ITEM = '22222222-2222-4222-8222-222222222222';
const LOCATION = '33333333-3333-4333-8333-333333333333';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function list() {
  return {
    id: LIST,
    householdId: 'home',
    name: 'Groceries',
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

function item(overrides: Record<string, unknown> = {}) {
  return {
    id: ITEM,
    householdId: 'home',
    listId: LIST,
    foodId: null,
    name: 'Milk',
    nameKey: 'milk',
    quantity: null,
    unit: null,
    checked: false,
    checkedBy: null,
    checkedAt: null,
    source: 'MANUAL',
    sourceModule: 'shopping',
    store: 'Costco',
    category: null,
    visibility: 'HOUSEHOLD',
    visibleUserIds: [],
    createdBy: 'member',
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

describe('shopping client', () => {
  it('adds an item with only a name and checks it off with restock fields', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({ url: String(input), init });
      const url = String(input);
      if (url.endsWith('/items') && init?.method === 'POST') {
        return jsonResponse(item(), 201);
      }
      if (url.endsWith('/check')) {
        return jsonResponse(item({ checked: true }));
      }
      return jsonResponse({ lists: [list()] });
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });

    await client.addShoppingItem(LIST, { name: 'Milk' });
    await client.checkShoppingItem(ITEM, {
      restockRequested: false,
      locationId: LOCATION,
    });

    expect(calls[0]?.url).toBe(
      `http://127.0.0.1:3001/shopping/lists/${LIST}/items`,
    );
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ name: 'Milk' }));
    expect(calls[1]?.url).toBe(
      `http://127.0.0.1:3001/shopping/items/${ITEM}/check`,
    );
    expect(calls[1]?.init?.body).toBe(
      JSON.stringify({ restockRequested: false, locationId: LOCATION }),
    );
  });

  it('lists household members for the visibility picker', async () => {
    const fetchImpl: ApiFetch = async () =>
      jsonResponse({
        members: [{ id: ITEM, displayName: 'Ada', role: 'ADMIN' }],
      });
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });
    await expect(client.listHouseholdMembers()).resolves.toEqual({
      members: [{ id: ITEM, displayName: 'Ada', role: 'ADMIN' }],
    });
  });
});
