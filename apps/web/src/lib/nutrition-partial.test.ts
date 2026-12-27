import type {
  FoodLogTotalsResponse,
  RecipeNutritionResponse,
} from '@vita/core';
import { describe, expect, it } from 'vitest';
import {
  foodLogPartialNutritionNote,
  recipePartialNutritionNote,
} from './nutrition-partial';

function recipeNutrition(
  overrides: Partial<RecipeNutritionResponse> = {},
): RecipeNutritionResponse {
  return {
    recipeId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    storedServings: '4',
    servings: '4',
    servingsSource: 'stored',
    status: 'complete',
    perRecipe: [],
    perServing: [],
    ingredients: [],
    issues: [],
    ...overrides,
  };
}

describe('partial nutrition notes', () => {
  it('stays quiet when recipe nutrition is complete', () => {
    expect(recipePartialNutritionNote(recipeNutrition())).toBeNull();
  });

  it('names the ingredient that could not be calculated', () => {
    const note = recipePartialNutritionNote(
      recipeNutrition({
        status: 'partial',
        ingredients: [
          {
            ingredientId: 'honey',
            name: 'Honey',
            quantity: '1',
            unit: 'tbsp',
            foodId: null,
            grams: null,
            status: 'uncalculated',
            issues: [],
          },
        ],
        issues: [
          {
            code: 'MISSING_FOOD',
            message:
              'Ingredient "Honey" has no Food link, so it was not calculated.',
            ingredientId: 'honey',
            ingredientName: 'Honey',
            foodId: null,
            nutrientCode: null,
          },
        ],
      }),
    );
    expect(note).toBe(
      'Honey could not be converted to grams or lacked nutrition data, so these totals are incomplete.',
    );
    expect(note).not.toContain('MISSING_FOOD');
    expect(note).not.toContain('VITC');
  });

  it('does not invent a note when a partial status has no actionable gaps', () => {
    expect(
      recipePartialNutritionNote(
        recipeNutrition({
          status: 'partial',
          issues: [],
          ingredients: [
            {
              ingredientId: 'flour',
              name: 'Flour',
              quantity: '100',
              unit: 'g',
              foodId: 'food',
              grams: 100,
              status: 'calculated',
              issues: [],
            },
          ],
        }),
      ),
    ).toBeNull();
  });

  it('explains incomplete food log totals without listing every nutrient', () => {
    const totals: FoodLogTotalsResponse = {
      date: '2026-12-25',
      userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      status: 'partial',
      nutrients: [],
      entries: [],
      missingEntryIds: ['11111111-1111-4111-8111-111111111111'],
      partialEntryIds: [],
    };
    expect(foodLogPartialNutritionNote(totals)).toMatch(/incomplete/);
    expect(
      foodLogPartialNutritionNote({
        ...totals,
        status: 'complete',
        missingEntryIds: [],
      }),
    ).toBeNull();
  });
});
