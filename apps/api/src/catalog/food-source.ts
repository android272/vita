import type { FoodSource } from '../generated/prisma/client.js';

export const IMPORTED_FOOD_SOURCES = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
  'VITA',
] as const;

export type ImportedFoodSource = (typeof IMPORTED_FOOD_SOURCES)[number];

export function isImportedFoodSource(
  source: FoodSource,
): source is ImportedFoodSource {
  return (IMPORTED_FOOD_SOURCES as readonly string[]).includes(source);
}

/**
 * Imported foods are read-only through the API.
 * Replacing them is the source translator's job, not a household edit.
 */
export class FoodReadOnlyError extends Error {
  readonly source: ImportedFoodSource;
  readonly action: 'update' | 'delete';

  constructor(source: ImportedFoodSource, action: 'update' | 'delete') {
    super(
      action === 'delete'
        ? `Imported ${source} foods cannot be deleted.`
        : `Imported ${source} foods cannot be changed.`,
    );
    this.name = 'FoodReadOnlyError';
    this.source = source;
    this.action = action;
  }
}

export function assertCustomFood(
  source: FoodSource,
  action: 'update' | 'delete',
): void {
  if (source === 'USER') {
    return;
  }
  if (!isImportedFoodSource(source)) {
    throw new Error(`Unknown food source ${String(source)}.`);
  }
  throw new FoodReadOnlyError(source, action);
}
