import { describe, expect, it } from 'vitest';
import {
  FOOD_LOG_REDACTED_TITLE,
  redactFoodLogSnapshot,
} from './food-log-redact.js';
import type { FoodLogEntryRecord } from './food-log.js';

const entry: FoodLogEntryRecord = {
  id: 'entry-1',
  householdId: 'home',
  userId: 'eater',
  ownershipScope: 'PERSONAL',
  sensitivity: 'STANDARD',
  eatenAt: new Date('2026-12-25T12:00:00.000Z'),
  recipeId: 'recipe-1',
  foodId: null,
  title: 'Secret stew',
  servings: '1',
  quantity: null,
  unit: null,
  photoAssetId: null,
  note: null,
  nutritionSnapshot: {
    status: 'missing',
    source: 'recipe',
    nutrients: [],
    issues: [],
  },
  createdAt: new Date('2026-12-25T12:00:00.000Z'),
  updatedAt: new Date('2026-12-25T12:00:00.000Z'),
};

describe('redactFoodLogSnapshot', () => {
  it('keeps the title when the viewer can see the recipe', () => {
    expect(
      redactFoodLogSnapshot(entry, { recipeVisible: true, foodVisible: true }),
    ).toMatchObject({ title: 'Secret stew', recipeId: 'recipe-1' });
  });

  it('hides a private recipe title snapshot from a viewer who cannot see the recipe', () => {
    expect(
      redactFoodLogSnapshot(entry, { recipeVisible: false, foodVisible: true }),
    ).toMatchObject({
      title: FOOD_LOG_REDACTED_TITLE,
      recipeId: null,
    });
  });
});
