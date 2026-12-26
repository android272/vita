import type { FoodLogNutritionSnapshot } from '@vita/types';
import { describe, expect, it } from 'vitest';
import { aggregateFoodLogTotals } from './food-log-totals.js';

const userId = '00000000-0000-4000-8000-000000000022';

describe('aggregateFoodLogTotals', () => {
  it('sums complete snapshots and reports a complete day', () => {
    const totals = aggregateFoodLogTotals('2026-12-24', userId, [
      entry('a', 'Oats', complete(100)),
      entry('b', 'Milk', complete(50)),
    ]);

    expect(totals).toMatchObject({
      date: '2026-12-24',
      userId,
      status: 'complete',
      missingEntryIds: [],
      partialEntryIds: [],
    });
    expect(totals.nutrients).toEqual([
      {
        code: 'ENERC_KCAL',
        name: 'Energy',
        unit: 'kcal',
        amount: 150,
        status: 'complete',
        displayTier: 'core',
        parentCode: null,
        displayOrder: 90,
      },
    ]);
  });

  it('flags missing free-text entries and still sums known nutrients', () => {
    const totals = aggregateFoodLogTotals('2026-12-24', userId, [
      entry('a', 'Oats', complete(100)),
      entry('b', 'Leftovers', missing()),
    ]);

    expect(totals.status).toBe('partial');
    expect(totals.missingEntryIds).toEqual(['b']);
    expect(totals.partialEntryIds).toEqual([]);
    expect(totals.nutrients[0]?.amount).toBe(100);
    expect(totals.entries.map((item) => item.status)).toEqual([
      'complete',
      'missing',
    ]);
  });

  it('flags partial recipe snapshots', () => {
    const totals = aggregateFoodLogTotals('2026-12-24', userId, [
      entry('a', 'Soup', partial(80)),
    ]);

    expect(totals.status).toBe('partial');
    expect(totals.partialEntryIds).toEqual(['a']);
    expect(totals.missingEntryIds).toEqual([]);
    expect(totals.nutrients[0]).toMatchObject({
      amount: 80,
      status: 'partial',
    });
  });

  it('reports missing when every entry lacks nutrition', () => {
    const totals = aggregateFoodLogTotals('2026-12-24', userId, [
      entry('a', 'Toast', missing()),
    ]);

    expect(totals.status).toBe('missing');
    expect(totals.nutrients).toEqual([]);
    expect(totals.missingEntryIds).toEqual(['a']);
  });

  it('treats an empty day as complete with no nutrients', () => {
    expect(aggregateFoodLogTotals('2026-12-24', userId, [])).toEqual({
      date: '2026-12-24',
      userId,
      status: 'complete',
      nutrients: [],
      entries: [],
      missingEntryIds: [],
      partialEntryIds: [],
    });
  });
});

function entry(
  id: string,
  title: string,
  nutrition: FoodLogNutritionSnapshot,
): { id: string; title: string; nutrition: FoodLogNutritionSnapshot } {
  return { id, title, nutrition };
}

function complete(amount: number): FoodLogNutritionSnapshot {
  return {
    status: 'complete',
    source: 'food',
    nutrients: [
      {
        code: 'ENERC_KCAL',
        name: 'Energy',
        unit: 'kcal',
        amount,
        status: 'complete',
        displayTier: 'core',
        parentCode: null,
        displayOrder: 90,
      },
    ],
    issues: [],
  };
}

function partial(amount: number): FoodLogNutritionSnapshot {
  return {
    status: 'partial',
    source: 'recipe',
    nutrients: [
      {
        code: 'ENERC_KCAL',
        name: 'Energy',
        unit: 'kcal',
        amount,
        status: 'partial',
        displayTier: 'core',
        parentCode: null,
        displayOrder: 90,
      },
    ],
    issues: [
      {
        code: 'MISSING_NUTRIENTS',
        message: 'Ingredient salt has no nutrient amounts.',
        ingredientId: 'salt',
        foodId: null,
        nutrientCode: null,
      },
    ],
  };
}

function missing(): FoodLogNutritionSnapshot {
  return {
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
  };
}
