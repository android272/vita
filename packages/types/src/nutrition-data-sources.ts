import type { NutritionImportSource } from './reference-import.js';

/**
 * Imported nutrition sources listed on Data sources and About.
 * `VITA` and `USER` are not licensed third-party datasets.
 */
export const NUTRITION_DATA_SOURCES = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
] as const satisfies readonly NutritionImportSource[];

export type NutritionDataSource = (typeof NUTRITION_DATA_SOURCES)[number];

export function isNutritionDataSource(
  value: string,
): value is NutritionDataSource {
  return (NUTRITION_DATA_SOURCES as readonly string[]).includes(value);
}

/**
 * Member-visible catalog status for one imported nutrition source.
 * Import errors, file paths, and other admin details are omitted.
 */
export interface NutritionDataSourceStatus {
  source: NutritionDataSource;
  /** True when at least one catalog food from this source is stored. */
  imported: boolean;
  foodCount: number;
  /** Latest successful dataset version, or null when none has succeeded. */
  datasetVersion: string | null;
}

/** `GET /nutrition/sources`. Readable by a signed-in household member. */
export interface NutritionDataSourcesResponse {
  sources: NutritionDataSourceStatus[];
}
