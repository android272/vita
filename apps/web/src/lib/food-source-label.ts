import type { FoodSource } from '@vita/core';

/** User-facing name for a catalog food source. */
export function foodSourceLabel(source: FoodSource): string {
  switch (source) {
    case 'USDA_FDC':
      return 'USDA FoodData Central';
    case 'CNF':
      return 'Canadian Nutrient File';
    case 'OPEN_FOOD_FACTS':
      return 'Open Food Facts';
    case 'VITA':
      return 'Vita';
    case 'USER':
      return 'Custom food';
  }
}
