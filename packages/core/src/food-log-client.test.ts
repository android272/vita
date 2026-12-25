import { describe, expect, it } from 'vitest';
import type { ApiFetch } from './api-client.js';
import { ApiClientError, createApiClient } from './api-client.js';

const ENTRY = '11111111-1111-4111-8111-111111111111';
const HOUSE = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const FOOD = '44444444-4444-4444-8444-444444444444';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function entry() {
  return {
    id: ENTRY,
    householdId: HOUSE,
    userId: USER,
    eatenAt: '2026-12-25T08:15:00.000Z',
    recipeId: null,
    recipe: null,
    foodId: FOOD,
    food: { id: FOOD, name: 'Oats' },
    title: 'Oats',
    servings: null,
    quantity: '80',
    unit: 'g',
    photo: null,
    note: null,
    nutrition: {
      status: 'complete',
      source: 'food',
      nutrients: [
        {
          code: 'ENERC_KCAL',
          name: 'Energy',
          unit: 'kcal',
          amount: 300,
          status: 'complete',
        },
      ],
      issues: [],
    },
    createdAt: '2026-12-25T08:15:00.000Z',
    updatedAt: '2026-12-25T08:15:00.000Z',
  };
}

describe('food log API client', () => {
  it('lists a day, loads totals, and writes an entry', async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      if (url.includes('/food-log/totals')) {
        return jsonResponse({
          date: '2026-12-25',
          userId: USER,
          status: 'complete',
          nutrients: entry().nutrition.nutrients,
          entries: [
            {
              id: ENTRY,
              title: 'Oats',
              status: 'complete',
              issues: [],
            },
          ],
          missingEntryIds: [],
          partialEntryIds: [],
        });
      }
      if ((init?.method ?? 'GET') === 'POST') {
        return jsonResponse(entry(), 201);
      }
      return jsonResponse({ entries: [entry()] });
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });

    const list = await client.listFoodLog({
      userId: USER,
      start: '2026-12-25',
      end: '2026-12-25',
    });
    const totals = await client.getFoodLogTotals({
      date: '2026-12-25',
      userId: USER,
    });
    const created = await client.createFoodLogEntry({
      eatenAt: '2026-12-25T08:15:00.000Z',
      foodId: FOOD,
      quantity: '80',
      unit: 'g',
    });

    expect(calls[0]?.url).toBe(
      `http://127.0.0.1:3001/food-log?userId=${USER}&start=2026-12-25&end=2026-12-25`,
    );
    expect(list.entries[0]?.food?.name).toBe('Oats');
    expect(totals.nutrients[0]?.amount).toBe(300);
    expect(created.id).toBe(ENTRY);
    expect(calls[2]?.body).toBe(
      JSON.stringify({
        eatenAt: '2026-12-25T08:15:00.000Z',
        foodId: FOOD,
        quantity: '80',
        unit: 'g',
      }),
    );
  });

  it('uploads a photo as multipart and rejects a bad id before calling the API', async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body,
      });
      return jsonResponse({
        ...entry(),
        photo: {
          id: '55555555-5555-4555-8555-555555555555',
          mimeType: 'image/png',
          byteSize: 12,
          status: 'READY',
          hasThumbnail: true,
          contentUrl: 'http://127.0.0.1:3001/files/photo/content',
          thumbnailUrl: 'http://127.0.0.1:3001/files/photo/thumbnail',
        },
      });
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });
    const file = new Blob(['png'], { type: 'image/png' });
    const attached = await client.attachFoodLogPhoto(ENTRY, file);
    expect(attached.photo?.hasThumbnail).toBe(true);
    expect(calls[0]?.url).toBe(`http://127.0.0.1:3001/food-log/${ENTRY}/photo`);
    expect(calls[0]?.body).toBeInstanceOf(FormData);
    expect((calls[0]?.body as FormData).get('file')).toBeInstanceOf(Blob);

    await expect(client.getFoodLogEntry('not-a-uuid')).rejects.toBeInstanceOf(
      ApiClientError,
    );
  });
});
