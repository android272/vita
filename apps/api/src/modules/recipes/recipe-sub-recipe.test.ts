import { describe, expect, it } from 'vitest';
import { RecipeInputError } from './recipe.error.js';
import {
  assertNoSubRecipeCycle,
  canonicalSubRecipeUnit,
  flattenExpandedIngredients,
  scaleIngredientRecord,
  subRecipeScale,
} from './recipe-sub-recipe.js';
import type { RecipeIngredientRecord, RecipeSubRecipeView } from './recipe.js';

describe('sub-recipe helpers', () => {
  it('canonicalizes batch and serving units', () => {
    expect(canonicalSubRecipeUnit('Batches')).toBe('batch');
    expect(canonicalSubRecipeUnit('serving')).toBe('serving');
    expect(canonicalSubRecipeUnit('cup')).toBeNull();
  });

  it('scales a batch and a serving amount against the stored yield', () => {
    expect(subRecipeScale('0.5', 'batch', '4')).toBe('0.5');
    expect(subRecipeScale('2', 'serving', '4')).toBe('0.5');
    expect(subRecipeScale('1', 'batch', '8')).toBe('1');
  });

  it('keeps fraction formatting when a sub-recipe amount is scaled', () => {
    const scaled = scaleIngredientRecord(fractionLine(), '0.5');
    expect(scaled.quantityDisplay).toBe('1/4');
    expect(scaled.quantityFormat).toBe('fraction');
    expect(scaled.quantityNumerator).toBe('1');
    expect(scaled.quantityDenominator).toBe('4');
  });

  it('flattens scaled nested sub-recipes and skips inaccessible links', () => {
    const flour = line({
      id: 'flour',
      name: 'flour',
      quantity: '0.5',
      unit: 'cup',
      foodId: 'food-flour',
    });
    const butter = line({
      id: 'butter',
      name: 'butter',
      quantity: '0.25',
      unit: 'cup',
    });
    const nestedStock = line({
      id: 'stock-link',
      name: 'Stock',
      quantity: '0.5',
      unit: 'batch',
      subRecipeId: 'stock',
      subRecipe: view('stock', [
        line({
          id: 'stock-flour',
          name: 'flour',
          quantity: '0.5',
          unit: 'cup',
          foodId: 'food-flour',
        }),
      ]),
    });
    const crust = line({
      id: 'crust-link',
      name: 'Pie crust',
      quantity: '0.5',
      unit: 'batch',
      subRecipeId: 'crust',
      subRecipe: view('crust', [flour, butter, nestedStock]),
    });
    const filling = line({
      id: 'filling',
      name: 'filling',
      quantity: '2',
      unit: 'cup',
    });
    const secret = line({
      id: 'secret-link',
      name: 'Secret crust',
      quantity: '1',
      unit: 'batch',
      subRecipeId: 'secret',
      subRecipe: null,
    });

    expect(flattenExpandedIngredients([crust, filling, secret])).toEqual([
      {
        id: 'flour',
        name: 'flour',
        foodId: 'food-flour',
        quantity: '0.5',
        unit: 'cup',
      },
      {
        id: 'butter',
        name: 'butter',
        foodId: null,
        quantity: '0.25',
        unit: 'cup',
      },
      {
        id: 'stock-flour',
        name: 'flour',
        foodId: 'food-flour',
        quantity: '0.5',
        unit: 'cup',
      },
      {
        id: 'filling',
        name: 'filling',
        foodId: null,
        quantity: '2',
        unit: 'cup',
      },
    ]);
  });

  it('leaves a recipe without sub-recipes unchanged', () => {
    const oil = line({
      id: 'oil',
      name: 'oil',
      quantity: '0.333333',
      unit: 'cup',
    });
    expect(flattenExpandedIngredients([oil])).toEqual([
      {
        id: 'oil',
        name: 'oil',
        foodId: null,
        quantity: '0.333333',
        unit: 'cup',
      },
    ]);
  });

  it('rejects a direct or nested cycle', async () => {
    const links = new Map<string, string[]>([
      ['b', ['c']],
      ['c', ['a']],
    ]);
    await expect(
      assertNoSubRecipeCycle('a', ['a'], async () => []),
    ).rejects.toThrow(RecipeInputError);
    await expect(
      assertNoSubRecipeCycle('a', ['b'], async (id) => links.get(id) ?? []),
    ).rejects.toThrow(/cannot include this recipe/);
    await expect(
      assertNoSubRecipeCycle('a', ['b'], async (id) =>
        id === 'b' ? ['c'] : [],
      ),
    ).resolves.toBeUndefined();
  });
});

function fractionLine(): RecipeIngredientRecord {
  return line({
    id: 'wine',
    name: 'wine',
    quantity: '0.5',
    quantityDisplay: '1/2',
    quantityFormat: 'fraction',
    quantityNumerator: '1',
    quantityDenominator: '2',
    unit: 'cup',
  });
}

function line(
  partial: Partial<RecipeIngredientRecord> &
    Pick<RecipeIngredientRecord, 'id' | 'name' | 'quantity' | 'unit'>,
): RecipeIngredientRecord {
  return {
    position: 0,
    quantityDisplay: partial.quantity,
    quantityFormat: 'decimal',
    quantityNumerator: partial.quantity,
    quantityDenominator: '1',
    foodId: null,
    subRecipeId: null,
    subRecipe: null,
    note: null,
    ...partial,
  };
}

function view(
  id: string,
  ingredients: readonly RecipeIngredientRecord[],
): RecipeSubRecipeView {
  return {
    id,
    title: id,
    servings: '2',
    prepMinutes: null,
    cookMinutes: null,
    scale: '0.5',
    ingredients,
    steps: [],
    ingredientHeadings: [],
    stepHeadings: [],
    extraTimes: [],
  };
}
