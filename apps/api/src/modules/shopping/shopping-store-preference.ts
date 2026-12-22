import {
  shoppingNameKey,
  type ShoppingStorePreferenceRecord,
} from './shopping.js';

export interface ShoppingStoreLookup {
  foodId: string | null;
  nameKey: string;
  category: string | null;
}

/**
 * Learned store for a later add.
 * foodId wins, then normalized name, then category.
 * An explicit store on the add is applied by the caller before this lookup.
 */
export function resolveLearnedStore(
  lookup: ShoppingStoreLookup,
  preferences: readonly ShoppingStorePreferenceRecord[],
): string | null {
  if (lookup.foodId !== null) {
    const food = findPreference(preferences, 'FOOD', lookup.foodId);
    if (food !== null) {
      return food;
    }
  }
  const named = findPreference(preferences, 'NAME', lookup.nameKey);
  if (named !== null) {
    return named;
  }
  if (lookup.category !== null && lookup.category.trim() !== '') {
    return findPreference(
      preferences,
      'CATEGORY',
      shoppingNameKey(lookup.category),
    );
  }
  return null;
}

export function preferenceWrites(input: {
  foodId: string | null;
  nameKey: string;
  category: string | null;
  store: string;
}): ShoppingStorePreferenceRecord[] {
  const writes: ShoppingStorePreferenceRecord[] = [];
  if (input.foodId !== null) {
    writes.push({ kind: 'FOOD', matchKey: input.foodId, store: input.store });
  }
  writes.push({ kind: 'NAME', matchKey: input.nameKey, store: input.store });
  if (input.category !== null && input.category.trim() !== '') {
    writes.push({
      kind: 'CATEGORY',
      matchKey: shoppingNameKey(input.category),
      store: input.store,
    });
  }
  return writes;
}

function findPreference(
  preferences: readonly ShoppingStorePreferenceRecord[],
  kind: ShoppingStorePreferenceRecord['kind'],
  matchKey: string,
): string | null {
  const match = preferences.find(
    (preference) =>
      preference.kind === kind && preference.matchKey === matchKey,
  );
  return match === undefined ? null : match.store;
}
