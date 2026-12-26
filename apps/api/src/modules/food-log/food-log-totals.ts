import {
  compareNutrientDisplay,
  isCoreWarningNutrient,
  readNutrientDisplayMetadata,
  type FoodLogNutritionSnapshot,
  type FoodLogNutritionStatus,
  type FoodLogNutrientTotal,
  type FoodLogTotalsResponse,
} from '@vita/types';

export interface FoodLogTotalsSource {
  id: string;
  title: string | null;
  nutrition: FoodLogNutritionSnapshot;
}

/**
 * Daily nutrition totals from cached entry snapshots.
 * Complete and partial snapshots contribute the nutrients they have.
 * Missing and partial entries are listed. The day is complete only when
 * every entry is complete.
 */
export function aggregateFoodLogTotals(
  date: string,
  userId: string,
  entries: readonly FoodLogTotalsSource[],
): FoodLogTotalsResponse {
  const totals = new Map<string, FoodLogNutrientTotal>();
  const missingEntryIds: string[] = [];
  const partialEntryIds: string[] = [];
  const listed = entries.map((entry) => {
    if (entry.nutrition.status === 'missing') {
      missingEntryIds.push(entry.id);
    } else if (entry.nutrition.status === 'partial') {
      partialEntryIds.push(entry.id);
    }
    for (const nutrient of entry.nutrition.nutrients) {
      addNutrient(totals, nutrient);
    }
    return {
      id: entry.id,
      title: entry.title,
      status: entry.nutrition.status,
      issues: entry.nutrition.issues,
    };
  });

  return {
    date,
    userId,
    status: dayStatus(entries.length, missingEntryIds, partialEntryIds, totals),
    nutrients: [...totals.values()].sort(compareNutrientDisplay),
    entries: listed,
    missingEntryIds,
    partialEntryIds,
  };
}

function addNutrient(
  totals: Map<string, FoodLogNutrientTotal>,
  nutrient: FoodLogNutrientTotal,
): void {
  const normalized = normalizeNutrient(nutrient);
  const existing = totals.get(normalized.code);
  if (existing === undefined) {
    totals.set(normalized.code, { ...normalized });
    return;
  }
  if (
    existing.unit.trim().toLowerCase() !== normalized.unit.trim().toLowerCase()
  ) {
    existing.status = 'partial';
    return;
  }
  existing.amount += normalized.amount;
  if (normalized.status === 'partial') {
    existing.status = 'partial';
  }
}

function normalizeNutrient(
  nutrient: FoodLogNutrientTotal,
): FoodLogNutrientTotal {
  return {
    ...nutrient,
    ...readNutrientDisplayMetadata(nutrient),
  };
}

function dayStatus(
  entryCount: number,
  missingEntryIds: readonly string[],
  partialEntryIds: readonly string[],
  totals: ReadonlyMap<string, FoodLogNutrientTotal>,
): FoodLogNutritionStatus {
  if (entryCount === 0) {
    return 'complete';
  }
  if (missingEntryIds.length === entryCount && totals.size === 0) {
    return 'missing';
  }
  if (missingEntryIds.length > 0 || partialEntryIds.length > 0) {
    return 'partial';
  }
  for (const nutrient of totals.values()) {
    if (
      nutrient.status === 'partial' &&
      isCoreWarningNutrient(nutrient.code, nutrient.displayTier)
    ) {
      return 'partial';
    }
  }
  return 'complete';
}
