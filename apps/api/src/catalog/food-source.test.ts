import { describe, expect, it } from 'vitest';
import { assertCustomFood, FoodReadOnlyError } from './food-source.js';

describe('assertCustomFood', () => {
  it('allows a household custom food', () => {
    expect(() => assertCustomFood('USER', 'update')).not.toThrow();
    expect(() => assertCustomFood('USER', 'delete')).not.toThrow();
  });

  it('rejects imported USDA and Vita foods with an explicit error', () => {
    expect(() => assertCustomFood('USDA_FDC', 'update')).toThrow(
      FoodReadOnlyError,
    );
    expect(() => assertCustomFood('USDA_FDC', 'delete')).toThrow(
      'Imported USDA_FDC foods cannot be deleted.',
    );
    expect(() => assertCustomFood('VITA', 'update')).toThrow(
      'Imported VITA foods cannot be changed.',
    );
    expect(() => assertCustomFood('VITA', 'delete')).toThrow(
      'Imported VITA foods cannot be deleted.',
    );
  });
});
