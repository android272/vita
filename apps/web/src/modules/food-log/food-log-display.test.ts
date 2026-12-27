import { describe, expect, it } from 'vitest';
import type { FoodLogEntryResponse, FoodLogTotalsResponse } from '@vita/core';
import {
  formatTime,
  groupEntriesByTime,
  partialNutritionNote,
} from './food-log-display';

const HOUSE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function entry(
  id: string,
  eatenAt: string,
  title: string,
): FoodLogEntryResponse {
  return {
    id,
    householdId: HOUSE,
    userId: ADA,
    eatenAt,
    recipeId: null,
    recipe: null,
    foodId: null,
    food: null,
    title,
    servings: null,
    quantity: null,
    unit: null,
    photo: null,
    note: null,
    nutrition: {
      status: 'missing',
      source: 'free-text',
      nutrients: [],
      issues: [],
    },
    createdAt: eatenAt,
    updatedAt: eatenAt,
  };
}

describe('food log display', () => {
  it('groups entries that share a UTC time', () => {
    const groups = groupEntriesByTime([
      entry(
        '11111111-1111-4111-8111-111111111111',
        '2026-12-25T18:00:00.000Z',
        'Dinner',
      ),
      entry(
        '22222222-2222-4222-8222-222222222222',
        '2026-12-25T08:15:00.000Z',
        'Oats',
      ),
      entry(
        '33333333-3333-4333-8333-333333333333',
        '2026-12-25T08:15:00.000Z',
        'Tea',
      ),
    ]);
    expect(groups.map((group) => group.label)).toEqual(['08:15', '18:00']);
    expect(groups[0]?.entries.map((row) => row.title)).toEqual(['Oats', 'Tea']);
    expect(formatTime('2026-12-25T08:15:00.000Z')).toBe('08:15');
  });

  it('explains partial and missing daily totals', () => {
    const partial: FoodLogTotalsResponse = {
      date: '2026-12-25',
      userId: ADA,
      status: 'partial',
      nutrients: [],
      entries: [],
      missingEntryIds: ['11111111-1111-4111-8111-111111111111'],
      partialEntryIds: [],
    };
    expect(partialNutritionNote(partial)).toMatch(/incomplete/);
    expect(
      partialNutritionNote({
        ...partial,
        status: 'complete',
        missingEntryIds: [],
      }),
    ).toBeNull();
    expect(partialNutritionNote({ ...partial, status: 'missing' })).toMatch(
      /missing/,
    );
  });
});
