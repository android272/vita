import type { PantryRollupResponse } from '@vita/types';
import { unionCategories } from './pantry-categories.js';
import { compareStockLines } from './pantry-consumption.js';
import { PantryUnitError } from './pantry.error.js';
import { pantryGroupKey, type PantryStockLine } from './pantry.js';
import {
  addDecimal,
  compareDecimal,
  convertQuantity,
} from './pantry-quantity.js';

/**
 * Household totals for the lines passed in.
 * The total uses the unit of the first line in draw order.
 * When a line cannot convert into that unit, the group is incompatible and
 * `lowStock` stays null. Callers then judge each line on its own threshold.
 * Several thresholds mean "keep at least this much". The household is low
 * when the total is at or below the highest converted threshold.
 */
export function rollUp(
  lines: readonly PantryStockLine[],
): PantryRollupResponse[] {
  const groups = new Map<string, PantryStockLine[]>();
  for (const line of lines) {
    const key = pantryGroupKey(line.foodId, line.nameKey);
    const list = groups.get(key) ?? [];
    list.push(line);
    groups.set(key, list);
  }
  const rollups: PantryRollupResponse[] = [];
  for (const [groupKey, group] of groups) {
    rollups.push(rollUpGroup(groupKey, group));
  }
  rollups.sort(
    (left, right) =>
      left.name.localeCompare(right.name) ||
      left.groupKey.localeCompare(right.groupKey),
  );
  return rollups;
}

/**
 * Item ids that are low.
 * Compatible groups use the household total. Incompatible groups use each
 * row's own quantity and threshold, because there is no combined total.
 */
export function lowStockItemIds(
  lines: readonly PantryStockLine[],
  rollups: readonly PantryRollupResponse[],
): Set<string> {
  const byGroup = new Map<string, PantryStockLine[]>();
  for (const line of lines) {
    const key = pantryGroupKey(line.foodId, line.nameKey);
    const list = byGroup.get(key) ?? [];
    list.push(line);
    byGroup.set(key, list);
  }
  const ids = new Set<string>();
  for (const rollup of rollups) {
    const group = byGroup.get(rollup.groupKey) ?? [];
    if (rollup.compatible) {
      if (rollup.lowStock === true) {
        for (const line of group) {
          ids.add(line.itemId);
        }
      }
      continue;
    }
    for (const line of group) {
      if (
        line.lowStockThreshold !== null &&
        compareDecimal(line.quantity, line.lowStockThreshold) <= 0
      ) {
        ids.add(line.itemId);
      }
    }
  }
  return ids;
}

export function isExpiringOnOrBefore(
  expiresAt: string | null,
  cutoff: string,
): boolean {
  return expiresAt !== null && expiresAt <= cutoff;
}

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function addUtcDays(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (match === null) {
    throw new Error(`Date "${isoDate}" is not YYYY-MM-DD.`);
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function rollUpGroup(
  groupKey: string,
  lines: readonly PantryStockLine[],
): PantryRollupResponse {
  const ordered = [...lines].sort(compareStockLines);
  const anchor = ordered[0];
  if (anchor === undefined) {
    throw new Error('Pantry roll-up received an empty group.');
  }
  const named = representative(lines);
  const converted = convertGroup(ordered, anchor.unit);
  if (converted === null) {
    return {
      groupKey,
      foodId: named.foodId,
      name: named.name,
      nameKey: named.nameKey,
      categories: unionCategories(lines.map((line) => line.categories)),
      compatible: false,
      totalQuantity: null,
      unit: null,
      lowStock: null,
      locations: ordered.map((line) => ({
        itemId: line.itemId,
        locationId: line.locationId,
        locationName: line.locationName,
        quantity: line.quantity,
        unit: line.unit,
        quantityInTotalUnit: null,
      })),
    };
  }
  return {
    groupKey,
    foodId: named.foodId,
    name: named.name,
    nameKey: named.nameKey,
    categories: unionCategories(lines.map((line) => line.categories)),
    compatible: true,
    totalQuantity: converted.total,
    unit: anchor.unit,
    lowStock: lowStockOf(ordered, anchor.unit, converted.total),
    locations: ordered.map((line, index) => ({
      itemId: line.itemId,
      locationId: line.locationId,
      locationName: line.locationName,
      quantity: line.quantity,
      unit: line.unit,
      quantityInTotalUnit: converted.parts[index] ?? null,
    })),
  };
}

function convertGroup(
  lines: readonly PantryStockLine[],
  unit: string,
): { total: string; parts: string[] } | null {
  const parts: string[] = [];
  let total = '0';
  for (const line of lines) {
    try {
      const part = convertQuantity(line.quantity, line.unit, unit);
      parts.push(part);
      total = addDecimal(total, part);
    } catch (error: unknown) {
      if (error instanceof PantryUnitError) {
        return null;
      }
      throw error;
    }
  }
  return { total, parts };
}

function lowStockOf(
  lines: readonly PantryStockLine[],
  unit: string,
  total: string,
): boolean | null {
  let highest: string | null = null;
  for (const line of lines) {
    if (line.lowStockThreshold === null) {
      continue;
    }
    const threshold = convertQuantity(line.lowStockThreshold, line.unit, unit);
    if (highest === null || compareDecimal(threshold, highest) > 0) {
      highest = threshold;
    }
  }
  if (highest === null) {
    return null;
  }
  return compareDecimal(total, highest) <= 0;
}

function representative(lines: readonly PantryStockLine[]): PantryStockLine {
  const sorted = [...lines].sort(
    (left, right) =>
      left.createdAt.getTime() - right.createdAt.getTime() ||
      left.itemId.localeCompare(right.itemId),
  );
  const first = sorted[0];
  if (first === undefined) {
    throw new Error('Pantry roll-up received an empty group.');
  }
  return first;
}
