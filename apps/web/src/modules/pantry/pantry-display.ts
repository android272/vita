import type {
  PantryDomain,
  PantryItemResponse,
  PantryLocationResponse,
  PantryLocationTreeNode,
  PantryRollupResponse,
} from '@vita/core';
import { PANTRY_DOMAINS } from '@vita/core';
import { formatQuantity, isUnitId, listUnits } from '@vita/units';

/** Matches the pantry API's expiring-soon window used by the kitchen filter. */
export const EXPIRING_SOON_DAYS = 7;

export type PantryView = 'location' | 'household';

export type PantryCategoryFilter = PantryDomain | 'all';

export interface PantryFilters {
  q: string;
  locationId: string;
  attention: boolean;
  category: PantryCategoryFilter;
  view: PantryView;
}

export interface LocationDepth {
  location: PantryLocationResponse;
  depth: number;
  parentName: string | null;
}

export interface SelectChoice {
  value: string;
  label: string;
}

const DECIMAL = /^(\d{1,10})(?:\.(\d{1,6}))?$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function defaultFilters(): PantryFilters {
  return {
    q: '',
    locationId: '',
    attention: false,
    category: 'food',
    view: 'location',
  };
}

export function filtersFromWorkspace(filters: {
  [key: string]: string;
}): PantryFilters {
  const defaults = defaultFilters();
  return {
    q: filters.q ?? '',
    locationId: filters.locationId ?? '',
    attention: filters.attention === 'true',
    category: categoryFilter(filters.category) ?? defaults.category,
    view: filters.view === 'household' ? 'household' : 'location',
  };
}

export function filtersToWorkspace(filters: PantryFilters): {
  [key: string]: string;
} {
  return {
    q: filters.q,
    locationId: filters.locationId,
    attention: filters.attention ? 'true' : 'false',
    category: filters.category,
    view: filters.view,
  };
}

export function categoryChoices(): SelectChoice[] {
  return [
    ...PANTRY_DOMAINS.map((domain) => ({
      value: domain,
      label: categoryLabel(domain),
    })),
    { value: 'all', label: 'All categories' },
  ];
}

export function categoryLabel(domain: PantryDomain): string {
  if (domain === 'food') {
    return 'Food';
  }
  if (domain === 'apothecary') {
    return 'Apothecary';
  }
  if (domain === 'cleaning') {
    return 'Cleaning';
  }
  if (domain === 'brewing') {
    return 'Brewing';
  }
  return 'Supplement';
}

export function unitChoices(): SelectChoice[] {
  return listUnits().map((unit) => ({
    value: unit.id,
    label: `${unit.singular} (${unit.id})`,
  }));
}

/**
 * UTC calendar day, matching `utcDay` in the pantry API so "expiring soon"
 * on the page agrees with `expiringWithinDays`.
 */
export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addUtcDays(isoDate: string, days: number): string {
  const match = DATE.exec(isoDate);
  if (match === null) {
    throw new Error(`Date "${isoDate}" is not YYYY-MM-DD.`);
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type ExpiryState = 'expired' | 'soon';

export function expiryState(
  expiresAt: string | null,
  today: string,
): ExpiryState | null {
  if (expiresAt === null || !DATE.test(expiresAt)) {
    return null;
  }
  if (expiresAt < today) {
    return 'expired';
  }
  if (expiresAt <= addUtcDays(today, EXPIRING_SOON_DAYS)) {
    return 'soon';
  }
  return null;
}

export function isLowStock(
  item: PantryItemResponse,
  rollup: PantryRollupResponse | undefined,
): boolean {
  if (rollup?.compatible === true) {
    return rollup.lowStock === true;
  }
  if (item.lowStockThreshold === null) {
    return false;
  }
  const compared = compareDecimal(item.quantity, item.lowStockThreshold);
  return compared !== null && compared <= 0;
}

export function rollupByGroup(
  rollups: readonly PantryRollupResponse[],
): Map<string, PantryRollupResponse> {
  return new Map(rollups.map((rollup) => [rollup.groupKey, rollup]));
}

export function itemNeedsAttention(
  item: PantryItemResponse,
  rollup: PantryRollupResponse | undefined,
  today: string,
): boolean {
  return (
    isLowStock(item, rollup) || expiryState(item.expiresAt, today) !== null
  );
}

export function rollupNeedsAttention(
  rollup: PantryRollupResponse,
  items: readonly PantryItemResponse[],
  today: string,
): boolean {
  if (rollup.lowStock === true) {
    return true;
  }
  return items.some(
    (item) =>
      item.groupKey === rollup.groupKey &&
      itemNeedsAttention(item, rollup, today),
  );
}

export function flattenLocations(
  tree: readonly PantryLocationTreeNode[],
): LocationDepth[] {
  const rows: LocationDepth[] = [];
  const walk = (
    nodes: readonly PantryLocationTreeNode[],
    depth: number,
    parentName: string | null,
  ): void => {
    for (const node of nodes) {
      rows.push({ location: node, depth, parentName });
      walk(node.children, depth + 1, node.name);
    }
  };
  walk(tree, 0, null);
  return rows;
}

export function descendantIds(
  locations: readonly PantryLocationResponse[],
  id: string,
): Set<string> {
  const children = new Map<string, string[]>();
  for (const location of locations) {
    if (location.parentId === null) {
      continue;
    }
    const list = children.get(location.parentId) ?? [];
    list.push(location.id);
    children.set(location.parentId, list);
  }
  const ids = new Set<string>();
  const stack = [...(children.get(id) ?? [])];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined || ids.has(current)) {
      continue;
    }
    ids.add(current);
    stack.push(...(children.get(current) ?? []));
  }
  return ids;
}

/** The chosen location plus every container nested under it. */
export function locationScope(
  locations: readonly PantryLocationResponse[],
  locationId: string,
): Set<string> | null {
  if (locationId === '') {
    return null;
  }
  const ids = descendantIds(locations, locationId);
  ids.add(locationId);
  return ids;
}

export function visibleLocations(
  rows: readonly LocationDepth[],
  items: readonly PantryItemResponse[],
  scope: Set<string> | null,
  hideEmpty: boolean,
): LocationDepth[] {
  const withItems = new Set(items.map((item) => item.locationId));
  const keep = new Set<string>();
  for (const row of rows) {
    if (scope !== null && !scope.has(row.location.id)) {
      continue;
    }
    if (!hideEmpty || withItems.has(row.location.id)) {
      keep.add(row.location.id);
    }
  }
  if (hideEmpty) {
    let grew = true;
    while (grew) {
      grew = false;
      for (const row of rows) {
        const parentId = row.location.parentId;
        if (
          keep.has(row.location.id) &&
          parentId !== null &&
          !keep.has(parentId) &&
          (scope === null || scope.has(parentId))
        ) {
          keep.add(parentId);
          grew = true;
        }
      }
    }
  }
  return rows.filter((row) => keep.has(row.location.id));
}

export function filterItems(
  items: readonly PantryItemResponse[],
  rollups: readonly PantryRollupResponse[],
  filters: PantryFilters,
  locations: readonly PantryLocationResponse[],
  today: string,
): PantryItemResponse[] {
  const groups = rollupByGroup(rollups);
  const scope = locationScope(locations, filters.locationId);
  const query = filters.q.trim().toLowerCase();
  return items.filter((item) => {
    if (query !== '' && !item.name.toLowerCase().includes(query)) {
      return false;
    }
    if (scope !== null && !scope.has(item.locationId)) {
      return false;
    }
    if (
      filters.attention &&
      !itemNeedsAttention(item, groups.get(item.groupKey), today)
    ) {
      return false;
    }
    return true;
  });
}

export function filterRollups(
  rollups: readonly PantryRollupResponse[],
  items: readonly PantryItemResponse[],
  filters: PantryFilters,
  locations: readonly PantryLocationResponse[],
  today: string,
): PantryRollupResponse[] {
  const scope = locationScope(locations, filters.locationId);
  const query = filters.q.trim().toLowerCase();
  return rollups.filter((rollup) => {
    if (query !== '' && !rollup.name.toLowerCase().includes(query)) {
      return false;
    }
    if (
      scope !== null &&
      !rollup.locations.some((location) => scope.has(location.locationId))
    ) {
      return false;
    }
    if (filters.attention && !rollupNeedsAttention(rollup, items, today)) {
      return false;
    }
    return true;
  });
}

export function reorderedSiblings(
  locations: readonly PantryLocationResponse[],
  id: string,
  direction: 'up' | 'down',
): { id: string; sortOrder: number }[] | null {
  const location = locations.find((item) => item.id === id);
  if (location === undefined) {
    return null;
  }
  const siblings = locations
    .filter((item) => item.parentId === location.parentId)
    .sort(
      (left, right) =>
        left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
    );
  const index = siblings.findIndex((item) => item.id === id);
  const neighbor = siblings[direction === 'up' ? index - 1 : index + 1];
  if (neighbor === undefined) {
    return null;
  }
  if (location.sortOrder === neighbor.sortOrder) {
    if (direction === 'up') {
      return [
        { id: location.id, sortOrder: neighbor.sortOrder },
        { id: neighbor.id, sortOrder: neighbor.sortOrder + 1 },
      ];
    }
    return [
      { id: neighbor.id, sortOrder: location.sortOrder },
      { id: location.id, sortOrder: location.sortOrder + 1 },
    ];
  }
  return [
    { id: location.id, sortOrder: neighbor.sortOrder },
    { id: neighbor.id, sortOrder: location.sortOrder },
  ];
}

export function parentChoices(
  rows: readonly LocationDepth[],
  editingId: string | null,
): SelectChoice[] {
  const blocked =
    editingId === null
      ? new Set<string>()
      : descendantIds(
          rows.map((row) => row.location),
          editingId,
        );
  if (editingId !== null) {
    blocked.add(editingId);
  }
  return [
    { value: '', label: 'No parent' },
    ...rows
      .filter((row) => !blocked.has(row.location.id))
      .map((row) => ({
        value: row.location.id,
        label: `${'· '.repeat(row.depth)}${row.location.name}`,
      })),
  ];
}

export function moveTargetChoices(
  rows: readonly LocationDepth[],
  locationId: string,
): SelectChoice[] {
  const blocked = descendantIds(
    rows.map((row) => row.location),
    locationId,
  );
  blocked.add(locationId);
  return rows
    .filter((row) => !blocked.has(row.location.id))
    .map((row) => ({
      value: row.location.id,
      label: row.location.name,
    }));
}

export function formatStock(quantity: string, unit: string): string {
  const amount = Number(quantity);
  if (!Number.isFinite(amount) || !isUnitId(unit)) {
    return `${quantity} ${unit}`;
  }
  return formatQuantity({ amount, unit }, { style: 'name' });
}

export function positiveQuantity(value: string): string | null {
  const trimmed = value.trim();
  const scaled = scaleDecimal(trimmed);
  if (scaled === null || scaled <= 0n) {
    return null;
  }
  return trimmed;
}

export function nonNegativeQuantity(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  if (scaleDecimal(trimmed) === null) {
    return null;
  }
  return trimmed;
}

export function optionalDate(value: string): string | null | undefined {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  const match = DATE.exec(trimmed);
  if (match === null) {
    return undefined;
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (date.toISOString().slice(0, 10) !== trimmed) {
    return undefined;
  }
  return trimmed;
}

export function compareDecimal(left: string, right: string): number | null {
  const a = scaleDecimal(left);
  const b = scaleDecimal(right);
  if (a === null || b === null) {
    return null;
  }
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function categoryFilter(
  value: string | undefined,
): PantryCategoryFilter | null {
  if (value === undefined || value === '') {
    return null;
  }
  if (value === 'all') {
    return 'all';
  }
  if ((PANTRY_DOMAINS as readonly string[]).includes(value)) {
    return value as PantryDomain;
  }
  return null;
}

function scaleDecimal(value: string): bigint | null {
  const match = DECIMAL.exec(value);
  if (match === null) {
    return null;
  }
  const whole = match[1] ?? '0';
  const fraction = (match[2] ?? '').padEnd(6, '0');
  return BigInt(whole) * 1_000_000n + BigInt(fraction);
}
