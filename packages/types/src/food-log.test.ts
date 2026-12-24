import { describe, expect, it } from 'vitest';
import {
  FOOD_LOG_NUTRITION_SOURCES,
  FOOD_LOG_NUTRITION_STATUSES,
  type FoodLogEntryResponse,
  type FoodLogTotalsResponse,
} from './food-log.js';

describe('food log types', () => {
  it('keeps complete, partial, and missing nutrition as different statuses', () => {
    expect(FOOD_LOG_NUTRITION_STATUSES).toEqual([
      'complete',
      'partial',
      'missing',
    ]);
    expect(FOOD_LOG_NUTRITION_SOURCES).toEqual(['recipe', 'food', 'free-text']);

    const entry: FoodLogEntryResponse = {
      id: '00000000-0000-4000-8000-000000000020',
      householdId: '00000000-0000-4000-8000-000000000021',
      userId: '00000000-0000-4000-8000-000000000022',
      eatenAt: '2026-12-24T12:00:00.000Z',
      recipeId: null,
      recipe: null,
      foodId: null,
      food: null,
      title: 'Leftover soup',
      servings: null,
      quantity: null,
      unit: null,
      photo: null,
      note: null,
      nutrition: {
        status: 'missing',
        source: 'free-text',
        nutrients: [],
        issues: [
          {
            code: 'MISSING_NUTRITION',
            message: 'Free-text entries have no nutrition data.',
            ingredientId: null,
            foodId: null,
            nutrientCode: null,
          },
        ],
      },
      createdAt: '2026-12-24T12:00:00.000Z',
      updatedAt: '2026-12-24T12:00:00.000Z',
    };
    expect(entry.nutrition.status).toBe('missing');

    const totals: FoodLogTotalsResponse = {
      date: '2026-12-24',
      userId: entry.userId,
      status: 'missing',
      nutrients: [],
      entries: [
        {
          id: entry.id,
          title: entry.title,
          status: 'missing',
          issues: entry.nutrition.issues,
        },
      ],
      missingEntryIds: [entry.id],
      partialEntryIds: [],
    };
    expect(totals.missingEntryIds).toEqual([entry.id]);
  });
});
