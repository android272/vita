import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INGREDIENT_UNIT,
  blankIngredient,
  emptyRecipeForm,
  ingredientIsBlank,
  moveRecipeRow,
  readRecipeDraft,
  serializeRecipeDraft,
  recipeFormFromResponse,
  validateRecipeForm,
  withTrailingBlankRows,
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
    expect(valid.input.ingredients[0]?.quantity).toBe('1 1/2');
    expect(valid.input.tags).toEqual(['spicy', 'dinner']);
    expect(valid.input.unitSystem).toBeNull();
  });

  it('keeps a sub-recipe link and accepts batch or serving units', () => {
    const blank = emptyRecipeForm();
    const ingredient = blank.ingredients[0];
    if (ingredient === undefined || 'kind' in ingredient) {
      throw new Error('Expected a blank ingredient row.');
    }
    const valid = validateRecipeForm({
      ...blank,
      title: 'Pot pie',
      servings: '4',
      ingredients: [
        {
          ...ingredient,
          quantity: '1/2',
          unit: 'batch',
          name: 'Pie crust',
          foodId: null,
          subRecipeId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        },
      ],
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) {
      return;
    }
    expect(valid.input.ingredients[0]).toMatchObject({
      quantity: '1/2',
      unit: 'batch',
      subRecipeId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      name: 'Pie crust',
    });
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

  it('loads ASCII amounts into the editor and keeps decimal 0.5', () => {
    const values = recipeFormFromResponse({
      id: 'recipe-1',
      householdId: 'home',
      moduleId: 'recipes',
      title: 'Broth',
      description: null,
      prepMinutes: null,
      cookMinutes: null,
      servings: '2',
      sourceUrl: null,
      unitSystem: null,
      tags: [],
      photo: null,
      ingredients: [
        {
          id: 'wine',
          position: 0,
          quantity: '0.333333',
          quantityDisplay: '1/3',
          quantityFormat: 'fraction',
          quantityNumerator: '1',
          quantityDenominator: '3',
          unit: 'cup',
          foodId: null,
          name: 'wine',
          note: null,
        },
        {
          id: 'salt',
          position: 1,
          quantity: '0.5',
          quantityDisplay: '0.5',
          quantityFormat: 'decimal',
          quantityNumerator: '1',
          quantityDenominator: '2',
          unit: 'tsp',
          foodId: null,
          name: 'salt',
          note: null,
        },
      ],
      steps: [],
      ingredientHeadings: [],
      stepHeadings: [],
      extraTimes: [],
      createdById: null,
      lastCookedAt: null,
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    });
    expect(
      values.ingredients[0] !== undefined && 'quantity' in values.ingredients[0]
        ? values.ingredients[0].quantity
        : null,
    ).toBe('1/3');
    expect(
      values.ingredients[1] !== undefined && 'quantity' in values.ingredients[1]
        ? values.ingredients[1].quantity
        : null,
    ).toBe('0.5');
  });

  it('round-trips a draft and rejects a draft that is not JSON', () => {
    const form = emptyRecipeForm();
    const ingredient: IngredientFormRow = {
      key: 'ing-4',
      quantity: '3/4',
      unit: 'tsp',
      foodId: null,
      subRecipeId: null,
      subRecipeAvailable: null,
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
    expect(
      restored.values.ingredients[0] !== undefined &&
        'quantity' in restored.values.ingredients[0]
        ? restored.values.ingredients[0].quantity
        : null,
    ).toBe('3/4');
    expect(readRecipeDraft('{').status).toBe('invalid');
    expect(readRecipeDraft(null).status).toBe('empty');
  });

  it('treats a default unit alone as a blank ingredient row', () => {
    const row = blankIngredient();
    expect(ingredientIsBlank(row)).toBe(true);
    expect(ingredientIsBlank({ ...row, unit: DEFAULT_INGREDIENT_UNIT })).toBe(
      true,
    );
    expect(ingredientIsBlank({ ...row, quantity: '1' })).toBe(false);
  });

  it('keeps one trailing blank row and ignores it on save', () => {
    const blank = emptyRecipeForm();
    expect(blank.ingredients).toHaveLength(1);
    expect(blank.steps).toHaveLength(1);
    const ingredient = blank.ingredients[0];
    const step = blank.steps[0];
    if (ingredient === undefined || step === undefined) {
      throw new Error('Expected trailing blank rows.');
    }

    const filled = withTrailingBlankRows({
      ...blank,
      title: 'Chili',
      servings: '4',
      ingredients: [
        {
          ...ingredient,
          quantity: '1',
          unit: 'cup',
          name: 'beans',
        },
      ],
      steps: [{ ...step, text: 'Simmer.' }],
    });
    expect(filled.ingredients).toHaveLength(2);
    expect(
      filled.ingredients[1] !== undefined &&
        !('kind' in filled.ingredients[1]) &&
        ingredientIsBlank(filled.ingredients[1]),
    ).toBe(true);
    expect(filled.steps).toHaveLength(2);
    expect(
      filled.steps[1] !== undefined && 'text' in filled.steps[1]
        ? filled.steps[1].text
        : null,
    ).toBe('');

    const saved = validateRecipeForm(filled);
    expect(saved.ok).toBe(true);
    if (!saved.ok) {
      return;
    }
    expect(saved.input.ingredients).toHaveLength(1);
    expect(saved.input.steps).toEqual([{ text: 'Simmer.' }]);

    const partialRow = { ...blankIngredient(), quantity: '2' };
    const partial = validateRecipeForm({
      ...filled,
      ingredients: [filled.ingredients[0]!, partialRow],
    });
    expect(partial.ok).toBe(false);
    if (partial.ok) {
      return;
    }
    expect(partial.errors.ingredients[partialRow.key]?.name).toBe(
      'Name is required.',
    );
    expect(partial.errors.ingredients[partialRow.key]?.unit).toBe(
      'Choose a unit.',
    );
  });

  it('restores a draft without a trailing blank by adding one', () => {
    const form = emptyRecipeForm();
    const ingredient: IngredientFormRow = {
      key: 'ing-4',
      quantity: '3/4',
      unit: 'tsp',
      foodId: null,
      subRecipeId: null,
      subRecipeAvailable: null,
      name: 'salt',
      note: '',
    };
    const restored = readRecipeDraft(
      serializeRecipeDraft({
        ...form,
        title: 'Soup',
        ingredients: [ingredient],
        steps: [{ key: 'step-4', text: 'Stir.' }],
      }),
    );
    expect(restored.status).toBe('restored');
    if (restored.status !== 'restored') {
      return;
    }
    expect(restored.values.ingredients).toHaveLength(2);
    expect(
      restored.values.ingredients[1] !== undefined &&
        !('kind' in restored.values.ingredients[1]) &&
        ingredientIsBlank(restored.values.ingredients[1]),
    ).toBe(true);
    expect(restored.values.steps).toHaveLength(2);
    expect(
      restored.values.steps[1] !== undefined &&
        'text' in restored.values.steps[1]
        ? restored.values.steps[1].text
        : null,
    ).toBe('');
  });

  it('saves named headings in list order and skips unnamed headings', () => {
    const blank = emptyRecipeForm();
    const ingredient = blank.ingredients[0];
    const step = blank.steps[0];
    if (ingredient === undefined || step === undefined) {
      throw new Error('Expected trailing blank rows.');
    }
    const saved = validateRecipeForm({
      ...blank,
      title: 'Meatloaf',
      servings: '4',
      ingredients: [
        { kind: 'heading', key: 'ing-20', name: '  Meatloaf  ' },
        {
          ...ingredient,
          quantity: '1',
          unit: 'lb',
          name: 'beef',
        },
        { kind: 'heading', key: 'ing-21', name: '   ' },
        { kind: 'heading', key: 'ing-22', name: 'Glaze' },
        {
          ...blankIngredient(),
          quantity: '1/4',
          unit: 'cup',
          name: 'ketchup',
        },
      ],
      steps: [
        { kind: 'heading', key: 'step-20', name: 'Meatloaf' },
        { ...step, text: 'Mix the beef.' },
        { kind: 'heading', key: 'step-21', name: '' },
        { key: 'step-22', text: 'Brush with glaze.' },
      ],
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) {
      return;
    }
    expect(saved.input.ingredients.map((item) => item.name)).toEqual([
      'beef',
      'ketchup',
    ]);
    expect(saved.input.ingredientHeadings).toEqual([
      { name: 'Meatloaf', beforeIndex: 0 },
      { name: 'Glaze', beforeIndex: 1 },
    ]);
    expect(saved.input.steps).toEqual([
      { text: 'Mix the beef.' },
      { text: 'Brush with glaze.' },
    ]);
    expect(saved.input.stepHeadings).toEqual([
      { name: 'Meatloaf', beforeIndex: 0 },
    ]);
  });

  it('reloads saved headings into the same editor positions', () => {
    const values = recipeFormFromResponse({
      id: 'recipe-1',
      householdId: 'home',
      moduleId: 'recipes',
      title: 'Meatloaf',
      description: null,
      prepMinutes: null,
      cookMinutes: null,
      servings: '4',
      sourceUrl: null,
      unitSystem: null,
      tags: [],
      photo: null,
      ingredients: [
        {
          id: 'beef',
          position: 0,
          quantity: '1',
          quantityDisplay: '1',
          quantityFormat: 'decimal',
          quantityNumerator: '1',
          quantityDenominator: '1',
          unit: 'lb',
          foodId: null,
          name: 'beef',
          note: null,
        },
        {
          id: 'ketchup',
          position: 1,
          quantity: '0.25',
          quantityDisplay: '1/4',
          quantityFormat: 'fraction',
          quantityNumerator: '1',
          quantityDenominator: '4',
          unit: 'cup',
          foodId: null,
          name: 'ketchup',
          note: null,
        },
      ],
      steps: [
        { id: 'step-1', position: 0, text: 'Mix the beef.' },
        { id: 'step-2', position: 1, text: 'Brush with glaze.' },
      ],
      ingredientHeadings: [
        {
          id: 'head-1',
          position: 0,
          beforeIndex: 0,
          name: 'Meatloaf',
        },
        {
          id: 'head-2',
          position: 1,
          beforeIndex: 1,
          name: 'Glaze',
        },
      ],
      stepHeadings: [
        {
          id: 'step-head-1',
          position: 0,
          beforeIndex: 0,
          name: 'Meatloaf',
        },
      ],
      extraTimes: [],
      createdById: null,
      lastCookedAt: null,
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    });
    expect(values.ingredients.map((row) => row.name)).toEqual([
      'Meatloaf',
      'beef',
      'Glaze',
      'ketchup',
      '',
    ]);
    expect(
      values.steps.map((row) => ('kind' in row ? row.name : row.text)),
    ).toEqual(['Meatloaf', 'Mix the beef.', 'Brush with glaze.', '']);
  });

  it('keeps one trailing blank extra time and ignores it on save', () => {
    const blank = emptyRecipeForm();
    expect(blank.extraTimes).toHaveLength(1);
    const filled = withTrailingBlankRows({
      ...blank,
      title: 'Chili',
      servings: '4',
      extraTimes: [{ key: 'time-1', name: 'Marinate', minutes: '30' }],
    });
    expect(filled.extraTimes).toHaveLength(2);
    expect(filled.extraTimes[1]?.name).toBe('');
    expect(filled.extraTimes[1]?.minutes).toBe('');

    const saved = validateRecipeForm(filled);
    expect(saved.ok).toBe(true);
    if (!saved.ok) {
      return;
    }
    expect(saved.input.extraTimes).toEqual([{ name: 'Marinate', minutes: 30 }]);

    const partial = validateRecipeForm({
      ...filled,
      extraTimes: [
        filled.extraTimes[0]!,
        { key: 'time-2', name: 'Chill', minutes: '' },
      ],
    });
    expect(partial.ok).toBe(false);
    if (partial.ok) {
      return;
    }
    expect(partial.errors.extraTimes['time-2']?.minutes).toBe(
      'Duration is required.',
    );

    const unnamed = validateRecipeForm({
      ...filled,
      extraTimes: [
        filled.extraTimes[0]!,
        { key: 'time-3', name: '', minutes: '15' },
      ],
    });
    expect(unnamed.ok).toBe(false);
    if (unnamed.ok) {
      return;
    }
    expect(unnamed.errors.extraTimes['time-3']?.name).toBe('Name is required.');
  });

  it('restores a draft without extra times by adding a trailing blank row', () => {
    const form = emptyRecipeForm();
    const restored = readRecipeDraft(
      serializeRecipeDraft({
        ...form,
        title: 'Soup',
        extraTimes: undefined as unknown as typeof form.extraTimes,
      }),
    );
    expect(restored.status).toBe('restored');
    if (restored.status !== 'restored') {
      return;
    }
    expect(restored.values.extraTimes).toHaveLength(1);
    expect(restored.values.extraTimes[0]?.name).toBe('');
  });
});
