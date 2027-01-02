import type { VolumeUnitId } from '@vita/units';
import type { NutrientDisplayTier } from './canonical-nutrients.js';

/**
 * Imported catalog sources a translation plan may write.
 * USER foods are household custom items and are never written here.
 * VITA is reserved for Vita's own reference data.
 */
export const CATALOG_IMPORT_FOOD_SOURCES = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
] as const;

export type CatalogImportFoodSource =
  (typeof CATALOG_IMPORT_FOOD_SOURCES)[number];

export function isCatalogImportFoodSource(
  source: string,
): source is CatalogImportFoodSource {
  return (CATALOG_IMPORT_FOOD_SOURCES as readonly string[]).includes(source);
}

export const USDA_FOOD_CATEGORY_SCHEME = 'usda_fdc_food_category';
export const CNF_FOOD_GROUP_SCHEME = 'cnf_food_group';

export interface PlannedNutrient {
  code: string;
  name: string;
  unit: string;
  displayTier: NutrientDisplayTier;
  parentCode: string | null;
  displayOrder: number;
  /**
   * Previous catalog codes this row replaces.
   * USDA uses this for nutrient numbers. Other sources leave it empty
   * unless they explicitly map onto a canonical nutrient.
   */
  legacyCodes: readonly string[];
}

export interface PlannedFoodNutrient {
  code: string;
  amountPer100g: string;
}

export interface PlannedPortion {
  position: number;
  description: string;
  gramWeight: string;
  volumeAmount: string | null;
  volumeUnit: VolumeUnitId | null;
}

export interface PlannedFoodIdentifier {
  sourceLocalKey: string;
  scheme: string;
  value: string;
}

export interface PlannedFoodAlias {
  sourceLocalKey: string;
  alias: string;
  aliasType: string;
  locale: string | null;
}

export interface PlannedFoodClassification {
  sourceLocalKey: string;
  schemeCode: string;
  termCode: string;
  termName: string;
}

export interface PlannedFood {
  sourceId: string;
  name: string;
  /** Optional. USDA writes null. */
  description?: string | null;
  scientificName?: string | null;
  category: string | null;
  brand: string | null;
  isPackaged?: boolean;
  /** Optional source-neutral dataset, such as USDA `foundation_food`. */
  sourceDataset?: string | null;
  rawPayloadHash?: string | null;
  transformations?: readonly string[];
  identifiers?: readonly PlannedFoodIdentifier[];
  aliases?: readonly PlannedFoodAlias[];
  classification?: PlannedFoodClassification | null;
  nutrients: PlannedFoodNutrient[];
  portions: PlannedPortion[];
}

/**
 * Source-agnostic catalog write produced by one source translator.
 * Foods are identified by `(source, sourceId)`.
 */
export interface CatalogTranslationPlan {
  source: CatalogImportFoodSource;
  nutrients: PlannedNutrient[];
  foods: PlannedFood[];
}

export interface CatalogWriteContext {
  importId: string | null;
  datasetVersion: string;
  transformationVersion: string;
}
