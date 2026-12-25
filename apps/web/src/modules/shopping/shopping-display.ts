import type {
  ShoppingItemGroupBy,
  ShoppingItemResponse,
  ShoppingVisibility,
} from '@vita/core';
import { listUnits } from '@vita/units';

export const SHOPPING_ROUTE = '/shopping';

export type ShoppingGroupView = 'flat' | ShoppingItemGroupBy;

export interface ShoppingViewState {
  listId: string | null;
  groupView: ShoppingGroupView;
  storeFilter: string;
}

export interface ShoppingItemGroup {
  key: string | null;
  label: string;
  items: ShoppingItemResponse[];
}

export interface SelectChoice {
  value: string;
  label: string;
}

export function defaultView(): ShoppingViewState {
  return { listId: null, groupView: 'flat', storeFilter: '' };
}

export function viewFromWorkspace(
  selectedRecordId: string | null,
  filters: { [key: string]: string },
): ShoppingViewState {
  const groupView =
    filters.groupView === 'store' || filters.groupView === 'category'
      ? filters.groupView
      : 'flat';
  return {
    listId: selectedRecordId,
    groupView,
    storeFilter: filters.storeFilter ?? '',
  };
}

export function viewToWorkspace(view: ShoppingViewState): {
  selectedRecordId: string | null;
  filters: { [key: string]: string };
} {
  return {
    selectedRecordId: view.listId,
    filters: {
      groupView: view.groupView,
      storeFilter: view.storeFilter,
    },
  };
}

export function shoppingNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function sortShoppingItems(
  items: readonly ShoppingItemResponse[],
): ShoppingItemResponse[] {
  return [...items].sort((left, right) => {
    if (left.checked !== right.checked) {
      return left.checked ? 1 : -1;
    }
    return left.name.localeCompare(right.name);
  });
}

export function uniqueStores(items: readonly ShoppingItemResponse[]): string[] {
  const stores = new Set<string>();
  for (const item of items) {
    if (item.store !== null && item.store.trim() !== '') {
      stores.add(item.store);
    }
  }
  return [...stores].sort((left, right) => left.localeCompare(right));
}

export function groupShoppingItems(
  items: readonly ShoppingItemResponse[],
  groupView: ShoppingGroupView,
): ShoppingItemGroup[] {
  const sorted = sortShoppingItems(items);
  if (groupView === 'flat') {
    return [{ key: null, label: 'Items', items: sorted }];
  }
  const groups = new Map<string | null, ShoppingItemResponse[]>();
  for (const item of sorted) {
    const key = groupView === 'store' ? item.store : item.category;
    const bucket = groups.get(key);
    if (bucket === undefined) {
      groups.set(key, [item]);
    } else {
      bucket.push(item);
    }
  }
  return [...groups.entries()]
    .sort(([left], [right]) => compareGroupKey(left, right))
    .map(([key, grouped]) => ({
      key,
      label: groupLabel(groupView, key),
      items: sortShoppingItems(grouped),
    }));
}

export function groupLabel(
  groupView: ShoppingGroupView,
  key: string | null,
): string {
  if (key !== null && key.trim() !== '') {
    return key;
  }
  return groupView === 'category' ? 'Unsorted' : 'No store';
}

export function visibilityLabel(visibility: ShoppingVisibility): string {
  if (visibility === 'PRIVATE') {
    return 'Private';
  }
  if (visibility === 'SELECTED_USERS') {
    return 'Selected members';
  }
  return 'Household';
}

export function sourceModuleLabel(sourceModule: string): string | null {
  if (sourceModule.trim() === '' || sourceModule === 'shopping') {
    return null;
  }
  return sourceModule;
}

export function learnedStoreForName(
  name: string,
  items: readonly ShoppingItemResponse[],
  remembered: ReadonlyMap<string, string>,
): string | null {
  const key = shoppingNameKey(name);
  if (key === '') {
    return null;
  }
  const rememberedStore = remembered.get(key);
  if (rememberedStore !== undefined) {
    return rememberedStore;
  }
  const match = items.find(
    (item) => item.nameKey === key && item.store !== null && item.store !== '',
  );
  return match?.store ?? null;
}

export function unitChoices(): SelectChoice[] {
  return [
    { value: '', label: 'No unit' },
    ...listUnits().map((unit) => ({
      value: unit.id,
      label: `${unit.singular} (${unit.id})`,
    })),
  ];
}

export function visibilityChoices(): SelectChoice[] {
  return [
    { value: 'HOUSEHOLD', label: 'Household' },
    { value: 'PRIVATE', label: 'Private' },
    { value: 'SELECTED_USERS', label: 'Selected members' },
  ];
}

export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addUtcDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function compareGroupKey(left: string | null, right: string | null): number {
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  return left.localeCompare(right);
}
