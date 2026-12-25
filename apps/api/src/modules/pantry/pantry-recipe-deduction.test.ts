import { describe, expect, it } from 'vitest';
import { planRecipeDeduction } from './pantry-recipe-deduction.js';
import { scaleQuantity } from './pantry-quantity.js';
import type { PantryItemRecord } from './pantry.js';

const FLOUR = '11111111-1111-4111-8111-111111111111';
const MILK = '22222222-2222-4222-8222-222222222222';
const EGGS = '33333333-3333-4333-8333-333333333333';

describe('planRecipeDeduction', () => {
  it('scales servings and keeps the calling moduleId', () => {
    expect(scaleQuantity('2', '2', '4')).toBe('1');
    const plan = planRecipeDeduction(
      [item({ id: 'flour-1', foodId: FLOUR, quantity: '4', unit: 'cup' })],
      {
        moduleId: 'apothecary',
        servings: '2',
        recipeServings: '4',
        ingredients: [
          {
            ingredientId: 'ing-flour',
            name: 'flour',
            foodId: FLOUR,
            quantity: '2',
            unit: 'cup',
          },
        ],
      },
    );
    expect(plan.moduleId).toBe('apothecary');
    expect(plan.deductions[0]?.requestedQuantity).toBe('1');
    expect(plan.issues).toEqual([]);
  });

  it('reports missing Food links, missing stock, short stock, and incompatible units', () => {
    const plan = planRecipeDeduction(
      [
        item({
          id: 'milk-cup',
          foodId: MILK,
          quantity: '1',
          unit: 'cup',
          locationName: 'Fridge',
        }),
        item({
          id: 'eggs-each',
          foodId: EGGS,
          quantity: '4',
          unit: 'each',
          locationName: 'Fridge',
        }),
      ],
      {
        moduleId: 'recipes',
        servings: '4',
        recipeServings: '4',
        ingredients: [
          {
            ingredientId: 'salt',
            name: 'salt',
            foodId: null,
            quantity: '1',
            unit: 'tsp',
          },
          {
            ingredientId: 'flour',
            name: 'flour',
            foodId: FLOUR,
            quantity: '1',
            unit: 'cup',
          },
          {
            ingredientId: 'milk',
            name: 'milk',
            foodId: MILK,
            quantity: '3',
            unit: 'cup',
          },
          {
            ingredientId: 'eggs',
            name: 'eggs',
            foodId: EGGS,
            quantity: '1',
            unit: 'cup',
          },
        ],
      },
    );

    expect(plan.deductions).toEqual([]);
    expect(plan.issues.map((issue) => issue.code)).toEqual([
      'NO_FOOD_LINK',
      'NOT_IN_PANTRY',
      'INSUFFICIENT_STOCK',
      'INCOMPATIBLE_UNITS',
    ]);
  });

  it('draws earliest expiry first across locations and reports each draw', () => {
    const plan = planRecipeDeduction(
      [
        item({
          id: 'later',
          foodId: MILK,
          quantity: '1',
          unit: 'cup',
          locationId: 'fridge',
          locationName: 'Fridge',
          locationSortOrder: 1,
          expiresAt: '2026-12-30',
        }),
        item({
          id: 'sooner',
          foodId: MILK,
          quantity: '1',
          unit: 'cup',
          locationId: 'freezer',
          locationName: 'Freezer',
          locationSortOrder: 2,
          expiresAt: '2026-12-26',
        }),
      ],
      {
        moduleId: 'recipes',
        servings: '1',
        recipeServings: '1',
        ingredients: [
          {
            ingredientId: 'milk',
            name: 'milk',
            foodId: MILK,
            quantity: '1.5',
            unit: 'cup',
          },
        ],
      },
    );

    expect(plan.issues).toEqual([]);
    expect(plan.deductions[0]?.drawn.map((draw) => draw.itemId)).toEqual([
      'sooner',
      'later',
    ]);
    expect(plan.deductions[0]?.drawn.map((draw) => draw.locationName)).toEqual([
      'Freezer',
      'Fridge',
    ]);
    expect(plan.deductions[0]?.drawn.map((draw) => draw.quantity)).toEqual([
      '1',
      '0.5',
    ]);
  });

  it('does not reuse stock already planned for an earlier ingredient', () => {
    const plan = planRecipeDeduction(
      [item({ id: 'flour-1', foodId: FLOUR, quantity: '1.5', unit: 'cup' })],
      {
        moduleId: 'brewery',
        servings: '1',
        recipeServings: '1',
        ingredients: [
          {
            ingredientId: 'first',
            name: 'flour',
            foodId: FLOUR,
            quantity: '1',
            unit: 'cup',
          },
          {
            ingredientId: 'second',
            name: 'flour',
            foodId: FLOUR,
            quantity: '1',
            unit: 'cup',
          },
        ],
      },
    );

    expect(plan.deductions).toHaveLength(1);
    expect(plan.issues).toEqual([
      expect.objectContaining({
        code: 'INSUFFICIENT_STOCK',
        ingredientId: 'second',
      }),
    ]);
  });
});

function item(
  overrides: Partial<PantryItemRecord> & { id: string },
): PantryItemRecord {
  return {
    householdId: 'home',
    locationId: overrides.locationId ?? 'pantry',
    locationName: overrides.locationName ?? 'Pantry',
    locationSortOrder: overrides.locationSortOrder ?? 0,
    foodId: overrides.foodId ?? FLOUR,
    name: overrides.name ?? 'Item',
    nameKey: 'item',
    groupKey: `food:${overrides.foodId ?? FLOUR}`,
    quantity: overrides.quantity ?? '1',
    unit: overrides.unit ?? 'cup',
    expiresAt: overrides.expiresAt ?? null,
    lowStockThreshold: null,
    categories: ['food'],
    createdById: 'cook',
    ownershipScope: 'HOUSEHOLD',
    visibility: 'HOUSEHOLD',
    privacyControllerUserId: 'cook',
    sensitivity: 'STANDARD',
    createdAt: overrides.createdAt ?? new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}
