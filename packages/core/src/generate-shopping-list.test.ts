import { describe, expect, it } from 'vitest';
import {
  generateShoppingList,
  InvalidShoppingListGenerationError,
} from './generate-shopping-list.js';

describe('generateShoppingList', () => {
  it('combines compatible units such as 1 cup and 8 tbsp', () => {
    const lines = generateShoppingList({
      meals: [
        meal('4', '4', [
          ingredient('Milk', '1', 'cup', 'food-milk'),
          ingredient('Milk', '8', 'tbsp', 'food-milk'),
        ]),
      ],
    });

    expect(lines).toEqual([
      {
        foodId: 'food-milk',
        name: 'Milk',
        nameKey: 'milk',
        quantity: '1.5',
        unit: 'cup',
        category: null,
      },
    ]);
  });

  it('scales ingredient quantities by planned servings', () => {
    const lines = generateShoppingList({
      meals: [
        meal('2', '4', [ingredient('Flour', '1.5', 'cup', 'food-flour')]),
      ],
    });

    expect(lines).toEqual([
      {
        foodId: 'food-flour',
        name: 'Flour',
        nameKey: 'flour',
        quantity: '3',
        unit: 'cup',
        category: null,
      },
    ]);
  });

  it('subtracts pantry stock in part, in full, and leaves incompatible units', () => {
    const partial = generateShoppingList({
      meals: [meal('1', '1', [ingredient('Rice', '2', 'cup', 'food-rice')])],
      pantry: [stock('Rice', '1', 'cup', 'food-rice')],
      subtractPantry: true,
    });
    expect(partial).toEqual([
      {
        foodId: 'food-rice',
        name: 'Rice',
        nameKey: 'rice',
        quantity: '1',
        unit: 'cup',
        category: null,
      },
    ]);

    const covered = generateShoppingList({
      meals: [meal('1', '1', [ingredient('Rice', '2', 'cup', 'food-rice')])],
      pantry: [stock('Rice', '3', 'cup', 'food-rice')],
      subtractPantry: true,
    });
    expect(covered).toEqual([]);

    const incompatible = generateShoppingList({
      meals: [meal('1', '1', [ingredient('Rice', '2', 'cup', 'food-rice')])],
      pantry: [stock('Rice', '200', 'g', 'food-rice')],
      subtractPantry: true,
    });
    expect(incompatible).toEqual([
      {
        foodId: 'food-rice',
        name: 'Rice',
        nameKey: 'rice',
        quantity: '2',
        unit: 'cup',
        category: null,
      },
    ]);
  });

  it('never subtracts pantry stock below zero', () => {
    const lines = generateShoppingList({
      meals: [
        meal('1', '1', [ingredient('Butter', '1', 'tbsp', 'food-butter')]),
      ],
      pantry: [stock('Butter', '8', 'tbsp', 'food-butter')],
      subtractPantry: true,
    });
    expect(lines).toEqual([]);
  });

  it('merges free-text items by normalized name only when units are compatible', () => {
    const lines = generateShoppingList({
      meals: [
        meal('1', '1', [
          ingredient('  Olive   Oil ', '1', 'cup', null),
          ingredient('olive oil', '8', 'tbsp', null),
        ]),
      ],
    });

    expect(lines).toEqual([
      {
        foodId: null,
        name: 'Olive   Oil',
        nameKey: 'olive oil',
        quantity: '1.5',
        unit: 'cup',
        category: null,
      },
    ]);
  });

  it('keeps items that cannot be merged as separate lines', () => {
    const lines = generateShoppingList({
      meals: [
        meal('1', '1', [
          ingredient('Flour', '1', 'cup', 'food-flour'),
          ingredient('Flour', '100', 'g', 'food-flour'),
          ingredient('Salt', '1', 'tsp', null),
          ingredient('Pepper', '1', 'tsp', null),
          ingredient('Onion', '1', 'each', null),
          ingredient('Onion', '1', 'cup', null),
        ]),
      ],
    });

    expect(lines).toEqual([
      {
        foodId: 'food-flour',
        name: 'Flour',
        nameKey: 'flour',
        quantity: '1',
        unit: 'cup',
        category: null,
      },
      {
        foodId: 'food-flour',
        name: 'Flour',
        nameKey: 'flour',
        quantity: '100',
        unit: 'g',
        category: null,
      },
      {
        foodId: null,
        name: 'Salt',
        nameKey: 'salt',
        quantity: '1',
        unit: 'tsp',
        category: null,
      },
      {
        foodId: null,
        name: 'Pepper',
        nameKey: 'pepper',
        quantity: '1',
        unit: 'tsp',
        category: null,
      },
      {
        foodId: null,
        name: 'Onion',
        nameKey: 'onion',
        quantity: '1',
        unit: 'each',
        category: null,
      },
      {
        foodId: null,
        name: 'Onion',
        nameKey: 'onion',
        quantity: '1',
        unit: 'cup',
        category: null,
      },
    ]);
  });

  it('rejects a meal that cannot be scaled', () => {
    expect(() =>
      generateShoppingList({
        meals: [meal('0', '2', [ingredient('Milk', '1', 'cup', null)])],
      }),
    ).toThrow(InvalidShoppingListGenerationError);
  });
});

function meal(
  recipeServings: string,
  plannedServings: string,
  ingredients: ReturnType<typeof ingredient>[],
) {
  return { recipeServings, plannedServings, ingredients };
}

function ingredient(
  name: string,
  quantity: string,
  unit: string,
  foodId: string | null,
) {
  return { foodId, name, quantity, unit };
}

function stock(
  name: string,
  quantity: string,
  unit: string,
  foodId: string | null,
) {
  return { foodId, name, quantity, unit };
}
