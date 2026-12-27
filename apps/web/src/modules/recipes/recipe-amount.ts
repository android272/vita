/**
 * Kitchen amounts for recipe fields.
 * Parsing, format, and scaling live in `@vita/core` so the API stores the
 * same ASCII display and exact rational the editor uses.
 */

import {
  KitchenAmountError,
  expandUnicodeFractions,
  parseKitchenAmount as parseCoreKitchenAmount,
} from '@vita/core';

export class RecipeAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeAmountError';
  }
}

export { expandUnicodeFractions };

/**
 * Parse `1 1/2`, `3/4`, `0.5`, or `2` into the decimal string used for
 * servings and other decimal-only fields.
 */
export function parseKitchenAmount(input: string, label = 'Quantity'): string {
  try {
    return parseCoreKitchenAmount(input, label);
  } catch (error: unknown) {
    if (error instanceof KitchenAmountError) {
      throw new RecipeAmountError(error.message);
    }
    throw error;
  }
}
