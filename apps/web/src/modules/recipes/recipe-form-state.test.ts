import { describe, expect, it } from 'vitest';
import {
  emptyRecipeForm,
  moveRecipeRow,
  readRecipeDraft,
  serializeRecipeDraft,
  validateRecipeForm,
  type IngredientFormRow,
} from './recipe-form-state';

describe('recipe form state', () => {
  it('moves a row down and leaves the ends alone', () => {
    const rows = ['a', 'b', 'c'];
    expect(moveRecipeRow(rows, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveRecipeRow(rows, 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveRecipeRow(rows, 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('reports field errors and accepts a fraction quantity', () => {
    const blank = emptyRecipeForm();
    const missing = validateRecipeForm(blank);
    expect(missing.ok).toBe(false);
    if (missing.ok) {
      return;
    }
    expect(missing.errors.title).toBe('Title is required.');
    expect(missing.errors.servings).toBe('Servings is required.');
    expect(missing.errors.form).toBe('Fix the fields marked below.');

    const ingredient = blank.ingredients[0];
    if (ingredient === undefined) {
      throw new Error('Expected a blank ingredient row.');
    }
    const invalid = validateRecipeForm({
      ...blank,
      title: 'Chili',
      servings: '4',
      ingredients: [
        { ...ingredient, quantity: 'abc', name: 'Salt', unit: 'cup' },
      ],
    });
    expect(invalid.ok).toBe(false);
    if (invalid.ok) {
      return;
    }
    expect(invalid.errors.ingredients[ingredient.key]?.quantity).toBe(
      'Quantity must be a number, decimal, or fraction such as 1 1/2.',
    );

    const valid = validateRecipeForm({
      ...blank,
      title: 'Chili',
      servings: '1 1/2',
      tags: 'spicy, dinner',
      ingredients: [
        {
          ...ingredient,
          quantity: '1 1/2',
          unit: 'cup',
          name: 'beans',
          foodId: null,
        },
      ],
      steps: [{ key: 'step-9', text: 'Simmer.' }],
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) {
      return;
    }
    expect(valid.input.servings).toBe('1.5');
    expect(valid.input.ingredients[0]?.quantity).toBe('1.5');
    expect(valid.input.tags).toEqual(['spicy', 'dinner']);
    expect(valid.input.unitSystem).toBeNull();
  });

  it('rejects a duplicated tag', () => {
    const form = emptyRecipeForm();
    const result = validateRecipeForm({
      ...form,
      title: 'Chili',
      servings: '2',
      tags: 'Spicy, spicy',
    });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.errors.tags).toBe('Tag "spicy" is duplicated.');
  });

  it('round-trips a draft and rejects a draft that is not JSON', () => {
    const form = emptyRecipeForm();
    const ingredient: IngredientFormRow = {
      key: 'ing-4',
      quantity: '3/4',
      unit: 'tsp',
      foodId: null,
      name: 'salt',
      note: '',
    };
    const values = { ...form, title: 'Soup', ingredients: [ingredient] };
    const restored = readRecipeDraft(serializeRecipeDraft(values));
    expect(restored.status).toBe('restored');
    if (restored.status !== 'restored') {
      return;
    }
    expect(restored.values.title).toBe('Soup');
    expect(restored.values.ingredients[0]?.quantity).toBe('3/4');
    expect(readRecipeDraft('{').status).toBe('invalid');
    expect(readRecipeDraft(null).status).toBe('empty');
  });
});
