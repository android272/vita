import type { NutrientDisplayTier } from './nutrient.js';

/**
 * Shared household food catalog, including instance-wide imported foods.
 * `category` is free-form text. A food may omit nutrients and portions.
 * Domain tags are not part of this type. Pantry stores them on the item.
 */

export const FOOD_SOURCES = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
  'VITA',
  'USER',
] as const;

export type FoodSource = (typeof FOOD_SOURCES)[number];

export function isFoodSource(value: string): value is FoodSource {
  return (FOOD_SOURCES as readonly string[]).includes(value);
}

/** Catalog reads may also return a combined linked food. */
export const FOOD_RECORD_SOURCES = [...FOOD_SOURCES, 'LINKED'] as const;

export type FoodRecordSource = (typeof FOOD_RECORD_SOURCES)[number];

export function isFoodRecordSource(value: string): value is FoodRecordSource {
  return (FOOD_RECORD_SOURCES as readonly string[]).includes(value);
}

/** One nutrient amount per 100 g of food. `amountPer100g` is a decimal string. */
export interface FoodNutrientAmount {
  id: string;
  code: string;
  name: string;
  unit: string;
  amountPer100g: string;
  /** Present on catalog reads after the nutrient taxonomy landed. */
  displayTier?: NutrientDisplayTier;
  parentCode?: string | null;
  displayOrder?: number;
  /** Present on combined linked-food reads. */
  suppliedBySource?: FoodRecordSource;
  suppliedByFoodId?: string;
}

/**
 * A measured portion. `gramWeight` is grams, as a decimal string.
 * `volumeAmount` and `volumeUnit` are both set or both null.
 * `volumeUnit` is a volume unit id from `@vita/units`.
 */
export interface FoodPortionRecord {
  id: string;
  description: string;
  gramWeight: string;
  volumeAmount: string | null;
  volumeUnit: string | null;
  /** Present on combined linked-food reads. */
  suppliedBySource?: FoodRecordSource;
  suppliedByFoodId?: string;
}

/**
 * `GET /foods/:id`, and the body of create, update, and delete.
 * `householdId` is null for imported `USDA_FDC`, `CNF`, `OPEN_FOOD_FACTS`,
 * and `VITA` foods.
 * Soft-deleted foods are not returned.
 */
/** Provenance for a catalog food, read from DataSource and SourceRecord. */
export interface FoodProvenance {
  sourceCode: string | null;
  sourceDisplayName: string | null;
  sourceRecordId: string | null;
  dataset: string | null;
  datasetVersion: string | null;
  importId: string | null;
  transformationVersion: string | null;
  transformations: unknown;
  attribution: string | null;
  licenseName: string | null;
  licenseUrl: string | null;
  extraLicenseName: string | null;
  extraLicenseUrl: string | null;
  redistributionPolicy: string | null;
}

export interface FoodRecord {
  id: string;
  householdId: string | null;
  name: string;
  description: string | null;
  source: FoodRecordSource;
  sourceId: string;
  category: string | null;
  brand: string | null;
  createdById: string | null;
  nutrients: FoodNutrientAmount[];
  portions: FoodPortionRecord[];
  createdAt: string;
  updatedAt: string;
  scientificName?: string | null;
  isPackaged?: boolean;
  provenance?: FoodProvenance | null;
}

/** Nutrient amount on create or update. `name` and `unit` define a new code. */
export interface FoodNutrientInput {
  code: string;
  name?: string;
  unit?: string;
  amountPer100g: string | number;
}

/** Portion on create or update. Volume fields are optional and paired. */
export interface FoodPortionInput {
  description: string;
  gramWeight: string | number;
  volumeAmount?: string | number | null;
  volumeUnit?: string | null;
}

/**
 * `POST /foods`. The server stores `source: USER` and generates `sourceId`.
 * `householdId`, when present, must match the session. It is not the owner.
 * Omit `nutrients` and `portions` to create a food with no nutrition data.
 */
export interface CreateFoodInput {
  name: string;
  description?: string | null;
  category?: string | null;
  brand?: string | null;
  nutrients?: FoodNutrientInput[];
  portions?: FoodPortionInput[];
  householdId?: string;
}

/**
 * `GET /foods?q=`. `source`, `limit`, and `offset` are optional.
 * `householdId`, when present, must match the session. It does not
 * choose which household's foods are searched.
 */
export interface FoodSearchQuery {
  q: string;
  source?: FoodSource;
  limit?: number;
  offset?: number;
  householdId?: string;
}

/**
 * One page of `GET /foods`. `source` is null when the request did not
 * filter by source. `foods` is empty when the page is past the end.
 * Soft-deleted foods and another household's custom foods are omitted.
 */
export interface FoodSearchPage {
  query: string;
  source: FoodSource | null;
  limit: number;
  offset: number;
  total: number;
  foods: FoodRecord[];
}

/**
 * `PATCH /foods/:id`. Omitted fields stay as they are.
 * `nutrients` or `portions`, when present, replace the whole set.
 * An empty array clears that set.
 */
export interface UpdateFoodInput {
  name?: string;
  description?: string | null;
  category?: string | null;
  brand?: string | null;
  nutrients?: FoodNutrientInput[];
  portions?: FoodPortionInput[];
  householdId?: string;
}
