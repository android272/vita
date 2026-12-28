import { describe, expect, it } from 'vitest';
import { RecipeInputError } from './recipe.error.js';
import {
  assertNoSubRecipeCycle,
  canonicalSubRecipeUnit,
  scaleIngredientRecord,
  subRecipeScale,
} from './recipe-sub-recipe.js';
import type { RecipeIngredientRecord } from './recipe.js';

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
  return {
    id: 'wine',
    position: 0,
    quantity: '0.5',
    quantityDisplay: '1/2',
    quantityFormat: 'fraction',
    quantityNumerator: '1',
    quantityDenominator: '2',
    unit: 'cup',
    foodId: null,
    subRecipeId: null,
    subRecipe: null,
    name: 'wine',
    note: null,
  };
}
