import { describe, expect, it } from 'vitest';
import type { ApiFetch } from './api-client.js';
import { ApiClientError, createApiClient } from './api-client.js';

const SLOT = '11111111-1111-4111-8111-111111111111';
const ENTRY = '22222222-2222-4222-8222-222222222222';
const RECIPE = '33333333-3333-4333-8333-333333333333';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function slot() {
  return {
    id: SLOT,
    householdId: 'home',
    name: 'Dinner',
    sortOrder: 2,
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

function entry() {
  return {
    id: ENTRY,
    householdId: 'home',
    date: '2026-12-22',
    slotId: SLOT,
    recipeId: RECIPE,
    recipe: {
      id: RECIPE,
      title: 'Weeknight chili',
      servings: '4',
      moduleId: 'recipes',
    },
    title: null,
    servings: '2',
    note: null,
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

describe('meal plan API client', () => {
  it('loads a week and copies the previous week', async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      if (url.includes('/meal-plan/copy-week')) {
        return jsonResponse({
          sourceWeekStart: '2026-12-14',
          targetWeekStart: '2026-12-21',
          copied: [entry()],
        });
      }
      return jsonResponse({
        start: '2026-12-21',
        end: '2026-12-27',
        slots: [slot()],
        entries: [entry()],
      });
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });

    const range = await client.listMealPlan('2026-12-21', '2026-12-27');
    const copied = await client.copyMealPlanWeek({
      sourceWeekStart: '2026-12-14',
      targetWeekStart: '2026-12-21',
    });

    expect(calls[0]?.url).toBe(
      'http://127.0.0.1:3001/meal-plan?start=2026-12-21&end=2026-12-27',
    );
    expect(range.entries[0]?.recipe?.title).toBe('Weeknight chili');
    expect(copied.copied).toHaveLength(1);
    expect(calls[1]?.body).toBe(
      JSON.stringify({
        sourceWeekStart: '2026-12-14',
        targetWeekStart: '2026-12-21',
      }),
    );
  });

  it('rejects a meal with neither a recipe nor a title before calling the API', async () => {
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: async () => jsonResponse({}),
    });
    await expect(
      client.createMealPlanEntry({
        date: '2026-12-22',
        slotId: SLOT,
      }),
    ).rejects.toBeInstanceOf(ApiClientError);
  });
});
