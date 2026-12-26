import {
  DEFAULT_NUTRIENT_DISPLAY,
  compareNutrientDisplay,
  isCoreNutrientCode,
  isUsdaNutrientNumber,
  readNutrientDisplayMetadata,
  type FoodNutrientAmount,
  type FoodRecord,
  type NutrientDisplayMetadata,
  type NutrientDisplayTier,
} from '@vita/types';
import {
  canonicalNutrientByCode,
  canonicalNutrientByUsdaNbr,
} from './canonical-nutrients.js';

/**
 * Display metadata for a nutrient code.
 * Catalog rows win, then the canonical taxonomy, then USDA-number defaults.
 */
export function nutrientDisplayMetadata(
  code: string,
  stored?: Partial<NutrientDisplayMetadata> | FoodNutrientAmount,
): NutrientDisplayMetadata {
  const canonical = canonicalFor(code);
  if (stored !== undefined) {
    const fromStored = readStored(stored);
    if (fromStored !== null) {
      return {
        displayTier: fromStored.displayTier,
        parentCode: fromStored.parentCode ?? canonical?.parentCode ?? null,
        displayOrder: fromStored.displayOrder,
      };
    }
  }
  if (canonical !== undefined) {
    return {
      displayTier: canonical.displayTier,
      parentCode: canonical.parentCode,
      displayOrder: canonical.displayOrder,
    };
  }
  if (isUsdaNutrientNumber(code)) {
    return DEFAULT_NUTRIENT_DISPLAY;
  }
  return {
    displayTier: isCoreNutrientCode(code) ? 'core' : 'detailed',
    parentCode: null,
    displayOrder: isCoreNutrientCode(code)
      ? 90
      : DEFAULT_NUTRIENT_DISPLAY.displayOrder,
  };
}

/**
 * Tier used when deciding whether a missing nutrient is an actionable gap.
 * Custom codes stay core even when the catalog default is `detailed`.
 */
export function nutrientWarningTier(
  code: string,
  stored?: Partial<NutrientDisplayMetadata> | FoodNutrientAmount,
): NutrientDisplayTier {
  const canonical = canonicalFor(code);
  if (canonical !== undefined) {
    return canonical.displayTier;
  }
  if (isCoreNutrientCode(code)) {
    return 'core';
  }
  if (isUsdaNutrientNumber(code)) {
    return 'detailed';
  }
  const storedTier = stored === undefined ? null : readStored(stored);
  if (
    storedTier !== null &&
    (storedTier.displayTier === 'vitamin_mineral' ||
      storedTier.displayTier === 'core')
  ) {
    return storedTier.displayTier;
  }
  return 'core';
}

export function displayMetadataForFoods(
  code: string,
  foods: readonly FoodRecord[],
): NutrientDisplayMetadata {
  const key = code.trim().toLowerCase();
  for (const food of foods) {
    for (const nutrient of food.nutrients) {
      if (nutrient.code.trim().toLowerCase() === key) {
        return nutrientDisplayMetadata(nutrient.code, nutrient);
      }
    }
  }
  return nutrientDisplayMetadata(code);
}

export function presentNutrientCode(code: string): string {
  return canonicalFor(code)?.code ?? code;
}

export function presentNutrientName(code: string, fallback: string): string {
  return canonicalFor(code)?.name ?? fallback;
}

export function presentNutrientUnit(code: string, fallback: string): string {
  return canonicalFor(code)?.unit ?? fallback;
}

export function sortNutrientTotals<
  T extends {
    readonly displayOrder: number;
    readonly name: string;
    readonly code: string;
  },
>(totals: readonly T[]): T[] {
  return [...totals].sort(compareNutrientDisplay);
}

export function warningTierForFoodNutrient(
  nutrient: FoodNutrientAmount,
): NutrientDisplayTier {
  return nutrientWarningTier(nutrient.code, nutrient);
}

function canonicalFor(code: string) {
  const trimmed = code.trim();
  return (
    canonicalNutrientByCode(trimmed.toLowerCase()) ??
    canonicalNutrientByUsdaNbr(trimmed)
  );
}

function readStored(
  stored: Partial<NutrientDisplayMetadata> | FoodNutrientAmount,
): NutrientDisplayMetadata | null {
  if (
    stored.displayTier === undefined &&
    stored.parentCode === undefined &&
    stored.displayOrder === undefined
  ) {
    return null;
  }
  return readNutrientDisplayMetadata(stored);
}
