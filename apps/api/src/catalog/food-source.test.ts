import { describe, expect, it } from 'vitest';
import { assertCustomFood, FoodReadOnlyError } from './food-source.js';

describe('assertCustomFood', () => {
  it('allows a household custom food', () => {
    expect(() => assertCustomFood('USER', 'update')).not.toThrow();
    expect(() => assertCustomFood('USER', 'delete')).not.toThrow();
  });

  it('rejects imported USDA, CNF, Open Food Facts, and Vita foods with an explicit error', () => {
    expect(() => assertCustomFood('USDA_FDC', 'update')).toThrow(
      FoodReadOnlyError,
    );
    expect(() => assertCustomFood('USDA_FDC', 'delete')).toThrow(
      'Imported USDA_FDC foods cannot be deleted.',
    );
    expect(() => assertCustomFood('CNF', 'update')).toThrow(
      'Imported CNF foods cannot be changed.',
    );
    expect(() => assertCustomFood('CNF', 'delete')).toThrow(
      'Imported CNF foods cannot be deleted.',
    );
    expect(() => assertCustomFood('OPEN_FOOD_FACTS', 'update')).toThrow(
      'Imported OPEN_FOOD_FACTS foods cannot be changed.',
    );
    expect(() => assertCustomFood('OPEN_FOOD_FACTS', 'delete')).toThrow(
      'Imported OPEN_FOOD_FACTS foods cannot be deleted.',
    );
    expect(() => assertCustomFood('VITA', 'update')).toThrow(
      'Imported VITA foods cannot be changed.',
    );
    expect(() => assertCustomFood('VITA', 'delete')).toThrow(
      'Imported VITA foods cannot be deleted.',
    );
  });
});
