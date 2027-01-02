import type { ReferenceImportEntityType } from '@vita/types';

export const NUTRITION_IMPORT_ENTITY_TYPES = [
  'foods',
  'nutrientDefinitions',
  'foodNutrients',
  'portions',
  'referenceData',
] as const;

export function emptyNutritionSourceCounts(): Record<
  ReferenceImportEntityType,
  number
> {
  return {
    foods: 0,
    nutrientDefinitions: 0,
    foodNutrients: 0,
    portions: 0,
    referenceData: 0,
  };
}

export function nutritionCountsFrom(input: {
  entityCounts?: Record<string, number> | null;
  totalImportedCount?: number | null;
}): {
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
} {
  const counts = input.entityCounts ?? {};
  return {
    foodCount: counts.foods ?? input.totalImportedCount ?? 0,
    nutrientCount: counts.nutrientDefinitions ?? 0,
    portionCount: counts.portions ?? 0,
  };
}
