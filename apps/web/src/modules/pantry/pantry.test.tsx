import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { ApiClientError, type ApiClient, type ModuleSummary } from '@vita/core';
import type {
  FoodRecord,
  PantryDomain,
  PantryItemCreateInput,
  PantryItemResponse,
  PantryItemUpdateInput,
  PantryLocationCreateInput,
  PantryLocationResponse,
  PantryLocationTreeNode,
  PantryLocationUpdateInput,
  PantryRollupResponse,
} from '@vita/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModuleScreen } from '../../components/module-screen';
import { ModulesContext } from '../../components/modules-context';
import { stubApiClient } from '../../test/stub-api-client';
import { PantryScreen } from './pantry-screen';
import { addUtcDays, utcToday } from './pantry-display';

const PANTRY = '11111111-1111-4111-8111-111111111111';
const FRIDGE = '22222222-2222-4222-8222-222222222222';
const FREEZER = '33333333-3333-4333-8333-333333333333';
const GARAGE = '44444444-4444-4444-8444-444444444444';
const CHEST = '55555555-5555-4555-8555-555555555555';
const MILK = '66666666-6666-4666-8666-666666666666';
const BUTTER_FRIDGE = '77777777-7777-4777-8777-777777777777';
const BUTTER_CHEST = '88888888-8888-4888-8888-888888888888';
const SOAP = '99999999-9999-4999-8999-999999999999';
const OATS = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MILK_FOOD = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const HOUSE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const pantryModule: ModuleSummary = {
  id: 'pantry',
  name: 'Pantry',
  description: 'Track what is in the kitchen and what is running low.',
  version: '0.1.0',
  permissions: ['pantry:read', 'pantry:write'],
  enabled: true,
  icon: 'archive',
  categories: ['kitchen'],
};

afterEach(() => {
  expect(window.localStorage.length).toBe(0);
});

function renderPantry(client: ApiClient, module = pantryModule): void {
  render(
    <ModulesContext.Provider
      value={{
        modules: [module],
        errorMessage: null,
        loading: false,
        reload: () => undefined,
        applyModule: () => undefined,
        client,
      }}
    >
      <PantryScreen module={module} />
    </ModulesContext.Provider>,
  );
}

function location(
  id: string,
  name: string,
  sortOrder: number,
  parentId: string | null,
): PantryLocationResponse {
  return {
    id,
    householdId: HOUSE,
    name,
    sortOrder,
    parentId,
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

function item(
  overrides: Partial<PantryItemResponse> &
    Pick<PantryItemResponse, 'id' | 'name'>,
): PantryItemResponse {
  return {
    householdId: HOUSE,
    locationId: FRIDGE,
    locationName: 'Fridge',
    foodId: null,
    nameKey: overrides.name.toLowerCase(),
    groupKey: `name:${overrides.name.toLowerCase()}`,
    quantity: '1',
    unit: 'cup',
    expiresAt: null,
    lowStockThreshold: null,
    categories: ['food'],
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

function buildTree(
  locations: readonly PantryLocationResponse[],
): PantryLocationTreeNode[] {
  const sorted = [...locations].sort(
    (left, right) =>
      left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
  );
  const nodes = new Map<string, PantryLocationTreeNode>(
    sorted.map((entry) => [entry.id, { ...entry, children: [] }]),
  );
  const roots: PantryLocationTreeNode[] = [];
  for (const entry of sorted) {
    const node = nodes.get(entry.id);
    if (node === undefined) {
      continue;
    }
    const parent =
      entry.parentId === null ? undefined : nodes.get(entry.parentId);
    if (parent === undefined) {
      roots.push(node);
    } else {
      parent.children.push(node);
    }
  }
  return roots;
}

function rollupsFor(
  rows: readonly PantryItemResponse[],
): PantryRollupResponse[] {
  const groups = new Map<string, PantryItemResponse[]>();
  for (const row of rows) {
    const list = groups.get(row.groupKey) ?? [];
    list.push(row);
    groups.set(row.groupKey, list);
  }
  return [...groups.values()]
    .map((group) => {
      const first = group[0];
      if (first === undefined) {
        throw new Error('Pantry group was empty.');
      }
      const units = new Set(group.map((row) => row.unit));
      const compatible = units.size === 1;
      const thresholds = group.filter((row) => row.lowStockThreshold !== null);
      const low = thresholds.some(
        (row) => Number(row.quantity) <= Number(row.lowStockThreshold),
      );
      return {
        groupKey: first.groupKey,
        foodId: first.foodId,
        name: first.name,
        nameKey: first.nameKey,
        categories: first.categories,
        compatible,
        totalQuantity: compatible
          ? String(group.reduce((sum, row) => sum + Number(row.quantity), 0))
          : null,
        unit: compatible ? first.unit : null,
        lowStock: !compatible ? null : thresholds.length === 0 ? null : low,
        locations: group.map((row) => ({
          itemId: row.id,
          locationId: row.locationId,
          locationName: row.locationName,
          quantity: row.quantity,
          unit: row.unit,
          quantityInTotalUnit: compatible ? row.quantity : null,
        })),
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

function seedItems(): PantryItemResponse[] {
  const soon = addUtcDays(utcToday(), 2);
  return [
    item({
      id: MILK,
      name: 'Milk',
      nameKey: 'milk',
      groupKey: `food:${MILK_FOOD}`,
      foodId: MILK_FOOD,
      locationId: FRIDGE,
      locationName: 'Fridge',
      quantity: '1',
      unit: 'cup',
      lowStockThreshold: '2',
      expiresAt: soon,
      categories: ['food'],
    }),
    item({
      id: BUTTER_FRIDGE,
      name: 'Butter',
      nameKey: 'butter',
      groupKey: 'name:butter',
      locationId: FRIDGE,
      locationName: 'Fridge',
      quantity: '1',
      unit: 'cup',
    }),
    item({
      id: BUTTER_CHEST,
      name: 'Butter',
      nameKey: 'butter',
      groupKey: 'name:butter',
      locationId: CHEST,
      locationName: 'Chest Freezer',
      quantity: '4',
      unit: 'each',
    }),
    item({
      id: SOAP,
      name: 'Soap',
      nameKey: 'soap',
      groupKey: 'name:soap',
      locationId: PANTRY,
      locationName: 'Pantry',
      quantity: '3',
      unit: 'each',
      categories: ['cleaning'],
    }),
  ];
}

function seedLocations(): PantryLocationResponse[] {
  return [
    location(PANTRY, 'Pantry', 0, null),
    location(FRIDGE, 'Fridge', 1, null),
    location(FREEZER, 'Freezer', 2, null),
    location(GARAGE, 'Garage', 3, null),
    location(CHEST, 'Chest Freezer', 4, GARAGE),
  ];
}

interface Harness {
  client: ApiClient;
  items: PantryItemResponse[];
  locations: PantryLocationResponse[];
  listPantryItems: ReturnType<typeof vi.fn>;
  createPantryItem: ReturnType<typeof vi.fn>;
  updatePantryItem: ReturnType<typeof vi.fn>;
  deletePantryItem: ReturnType<typeof vi.fn>;
  consumePantryItem: ReturnType<typeof vi.fn>;
  consumePantry: ReturnType<typeof vi.fn>;
  createPantryLocation: ReturnType<typeof vi.fn>;
  updatePantryLocation: ReturnType<typeof vi.fn>;
  deletePantryLocation: ReturnType<typeof vi.fn>;
  searchFoods: ReturnType<typeof vi.fn>;
}

function harness(): Harness {
  const items = seedItems();
  const locations = seedLocations();
  const visible = (category: string | undefined): PantryItemResponse[] => {
    const domain = category ?? 'food';
    if (domain === 'all') {
      return items;
    }
    return items.filter((row) =>
      row.categories.includes(domain as PantryDomain),
    );
  };
  const listPantryItems = vi.fn(async (query?: { category?: string }) => {
    const rows = visible(query?.category);
    return { items: rows, rollups: rollupsFor(rows) };
  });
  const createPantryItem = vi.fn(async (input: PantryItemCreateInput) => {
    const created = item({
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      name: input.name,
      nameKey: input.name.toLowerCase(),
      groupKey:
        input.foodId === null || input.foodId === undefined
          ? `name:${input.name.toLowerCase()}`
          : `food:${input.foodId}`,
      foodId: input.foodId ?? null,
      locationId: input.locationId,
      locationName:
        locations.find((row) => row.id === input.locationId)?.name ?? 'Pantry',
      quantity: input.quantity,
      unit: input.unit,
      expiresAt: input.expiresAt ?? null,
      lowStockThreshold: input.lowStockThreshold ?? null,
      categories: [...(input.categories ?? ['food'])] as PantryDomain[],
    });
    items.push(created);
    return created;
  });
  const updatePantryItem = vi.fn(
    async (id: string, input: PantryItemUpdateInput) => {
      const found = items.find((row) => row.id === id);
      if (found === undefined) {
        throw new Error('Missing pantry item.');
      }
      if (input.quantity !== undefined) {
        found.quantity = input.quantity;
      }
      if (input.name !== undefined) {
        found.name = input.name;
      }
      if (input.locationId !== undefined) {
        found.locationId = input.locationId;
        found.locationName =
          locations.find((row) => row.id === input.locationId)?.name ??
          found.locationName;
      }
      return found;
    },
  );
  const deletePantryItem = vi.fn(async (id: string) => {
    const index = items.findIndex((row) => row.id === id);
    if (index >= 0) {
      items.splice(index, 1);
    }
  });
  const consumePantryItem = vi.fn(
    async (id: string, input: { quantity: string; unit: string }) => {
      const found = items.find((row) => row.id === id);
      if (found === undefined) {
        throw new Error('Missing pantry item.');
      }
      if (input.unit !== found.unit) {
        throw new ApiClientError(
          `POST /pantry/items/:id/consume failed (400): Cannot consume ${input.unit} from ${found.locationName} because that stock is stored in ${found.unit}, which is not a compatible unit.`,
          { status: 400, url: 'http://127.0.0.1:3001/pantry/items' },
        );
      }
      if (Number(input.quantity) > Number(found.quantity)) {
        throw new ApiClientError(
          'POST /pantry/items/:id/consume failed (400): Not enough stock. That would take the quantity below zero.',
          { status: 400, url: 'http://127.0.0.1:3001/pantry/items' },
        );
      }
      found.quantity = String(Number(found.quantity) - Number(input.quantity));
      return {
        groupKey: found.groupKey,
        foodId: found.foodId,
        name: found.name,
        requestedQuantity: input.quantity,
        requestedUnit: input.unit,
        drawn: [],
        items: [found],
      };
    },
  );
  const consumePantry = vi.fn(async () => ({
    groupKey: 'name:butter',
    foodId: null,
    name: 'Butter',
    requestedQuantity: '1',
    requestedUnit: 'cup',
    drawn: [],
    items: [],
  }));
  const createPantryLocation = vi.fn(
    async (input: PantryLocationCreateInput) => {
      const created = location(
        'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        input.name,
        locations.length,
        input.parentId ?? null,
      );
      locations.push(created);
      return created;
    },
  );
  const updatePantryLocation = vi.fn(
    async (id: string, input: PantryLocationUpdateInput) => {
      const found = locations.find((row) => row.id === id);
      if (found === undefined) {
        throw new Error('Missing location.');
      }
      if (input.name !== undefined) {
        found.name = input.name;
      }
      if (input.sortOrder !== undefined) {
        found.sortOrder = input.sortOrder;
      }
      if (input.parentId !== undefined) {
        found.parentId = input.parentId;
      }
      return found;
    },
  );
  const deletePantryLocation = vi.fn(
    async (id: string, input?: { moveToLocationId?: string | null }) => {
      const children = locations.filter((row) => row.parentId === id);
      const held = items.filter((row) => row.locationId === id);
      const moveTo = input?.moveToLocationId ?? null;
      if ((children.length > 0 || held.length > 0) && moveTo === null) {
        throw new ApiClientError(
          'DELETE /pantry/locations/:id failed (409): Location still holds items or child locations. Pass moveToLocationId to move them before deleting.',
          { status: 409, url: 'http://127.0.0.1:3001/pantry/locations' },
        );
      }
      if (moveTo !== null) {
        for (const row of held) {
          row.locationId = moveTo;
          row.locationName =
            locations.find((entry) => entry.id === moveTo)?.name ??
            row.locationName;
        }
        for (const child of children) {
          child.parentId = moveTo;
        }
      }
      const index = locations.findIndex((row) => row.id === id);
      if (index >= 0) {
        locations.splice(index, 1);
      }
    },
  );
  const oats: FoodRecord = {
    id: OATS,
    householdId: null,
    name: 'Rolled oats',
    description: null,
    source: 'USDA_FDC',
    sourceId: '1',
    category: 'Cereal',
    brand: null,
    createdById: null,
    nutrients: [],
    portions: [],
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
  const searchFoods = vi.fn(async (query: { q: string }) => ({
    query: query.q,
    source: null,
    limit: 8,
    offset: 0,
    total: 1,
    foods: [oats],
  }));
  const client = stubApiClient({
    listPantryLocations: async () => ({
      locations: [...locations],
      tree: buildTree(locations),
    }),
    listPantryItems,
    createPantryItem,
    updatePantryItem,
    deletePantryItem,
    consumePantryItem,
    consumePantry,
    createPantryLocation,
    updatePantryLocation,
    deletePantryLocation,
    searchFoods,
  });
  return {
    client,
    items,
    locations,
    listPantryItems,
    createPantryItem,
    updatePantryItem,
    deletePantryItem,
    consumePantryItem,
    consumePantry,
    createPantryLocation,
    updatePantryLocation,
    deletePantryLocation,
    searchFoods,
  };
}

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  label: string | RegExp,
  option: string,
): Promise<void> {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('pantry screen', () => {
  it('defaults to food, shows low-stock and expiring items, and filters the rest', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderPantry(api.client);

    expect(await screen.findByText('Milk')).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Pantry' }),
    ).toBeTruthy();
    expect(api.listPantryItems).toHaveBeenCalledWith(
      { category: 'food' },
      expect.any(AbortSignal),
    );
    expect(screen.getAllByText('Low stock').length).toBeGreaterThan(0);
    expect(screen.getByText(/Expiring soon/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Chest Freezer' })).toBeTruthy();
    expect(screen.getByText('Inside Garage')).toBeTruthy();
    expect(screen.queryByText('Soap')).toBeNull();

    await choose(user, 'Category', 'Cleaning');
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(await screen.findByText('Soap')).toBeTruthy();
    expect(screen.queryByText('Milk')).toBeNull();
    expect(api.listPantryItems).toHaveBeenCalledWith(
      { category: 'cleaning' },
      expect.any(AbortSignal),
    );

    await choose(user, 'Category', 'All categories');
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(await screen.findByText('Milk')).toBeTruthy();
    expect(screen.getByText('Soap')).toBeTruthy();

    await user.click(
      screen.getByRole('checkbox', { name: /Low stock or expiring soon/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(screen.getByText('Milk')).toBeTruthy();
    expect(screen.queryByText('Butter')).toBeNull();
    expect(screen.queryByText('Soap')).toBeNull();

    await user.click(
      screen.getByRole('checkbox', { name: /Low stock or expiring soon/ }),
    );
    await user.type(
      screen.getByRole('searchbox', { name: 'Search' }),
      'butter{Enter}',
    );
    expect(screen.queryByText('Milk')).toBeNull();
    expect(screen.getAllByText('Butter').length).toBeGreaterThan(0);

    await user.clear(screen.getByRole('searchbox', { name: 'Search' }));
    await choose(user, 'Location', 'Garage');
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(screen.queryByText('Milk')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Chest Freezer' })).toBeTruthy();
    expect(screen.getByText('Inside Garage')).toBeTruthy();
  });

  it('switches between location groups and the household roll-up', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderPantry(api.client);
    expect(await screen.findByText('Inside Garage')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: 'Household' }));
    expect(
      screen.getByText('Units cannot be combined across locations.'),
    ).toBeTruthy();
    expect(screen.getByText(/1 cup across locations/)).toBeTruthy();
    expect(screen.getAllByText('Low stock').length).toBeGreaterThan(0);
    const butter = screen.getByRole('region', { name: 'Butter' });
    expect(within(butter).getByText(/Fridge: 1 cup/)).toBeTruthy();
    expect(within(butter).getByText(/Chest Freezer: 4 each/)).toBeTruthy();

    await user.click(
      within(butter).getByRole('button', {
        name: 'Consume Butter across locations',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Consume' }));
    expect(api.consumePantry).toHaveBeenCalledWith({
      quantity: '1',
      unit: 'cup',
      name: 'Butter',
    });

    await user.click(await screen.findByRole('tab', { name: 'By location' }));
    expect(await screen.findByRole('heading', { name: 'Fridge' })).toBeTruthy();
  });

  it('adds a catalog item and a typed item, then edits, consumes, and removes stock', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderPantry(api.client);
    expect(await screen.findByText('Milk')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    expect(screen.queryByText('(required)')).toBeNull();
    expect(
      screen.getByRole('textbox', { name: 'Expiry date (optional)' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('textbox', { name: 'Name' })
        .getAttribute('aria-required'),
    ).toBe('true');
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'Oats');
    await user.click(screen.getByRole('button', { name: 'Search catalog' }));
    expect(api.searchFoods).toHaveBeenCalledWith(
      { q: 'Oats', limit: 8 },
      expect.any(AbortSignal),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Use Rolled oats' }),
    );
    await choose(user, /Storage location/, 'Freezer');
    const quantity = screen.getByRole('textbox', { name: /Quantity/ });
    await user.type(quantity, 'nope');
    await user.click(screen.getByRole('button', { name: 'Save item' }));
    expect(screen.getByRole('alert').textContent).toContain(
      'Quantity must be a positive number',
    );
    expect(api.createPantryItem).not.toHaveBeenCalled();
    await user.clear(quantity);
    await user.type(quantity, '2');
    await choose(user, /^Unit/, 'cup (cup)');
    await user.type(
      screen.getByRole('textbox', { name: /Expiry date/ }),
      '2026-12-30',
    );
    await user.type(
      screen.getByRole('textbox', { name: /Low-stock threshold/ }),
      '1',
    );
    await user.click(screen.getByRole('button', { name: 'Save item' }));
    expect(await screen.findByText('Added Rolled oats.')).toBeTruthy();
    expect(api.createPantryItem).toHaveBeenCalledWith({
      locationId: FREEZER,
      name: 'Rolled oats',
      quantity: '2',
      unit: 'cup',
      foodId: OATS,
      expiresAt: '2026-12-30',
      lowStockThreshold: '1',
      categories: ['food'],
    });
    expect(
      await screen.findByRole('heading', { name: 'Freezer' }),
    ).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'Loose tea');
    await user.type(screen.getByRole('textbox', { name: /Quantity/ }), '3');
    await user.click(screen.getByRole('button', { name: 'Save item' }));
    expect(await screen.findByText('Added Loose tea.')).toBeTruthy();
    expect(api.createPantryItem).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'Loose tea',
        foodId: null,
        quantity: '3',
        unit: 'each',
        locationId: PANTRY,
      }),
    );

    await user.click(
      await screen.findByRole('button', { name: 'Edit Milk in Fridge' }),
    );
    const editQuantity = screen.getByRole('textbox', { name: /Quantity/ });
    await user.clear(editQuantity);
    await user.type(editQuantity, '3');
    await user.click(screen.getByRole('button', { name: 'Save item' }));
    expect(await screen.findByText('Saved Milk.')).toBeTruthy();
    expect(api.updatePantryItem).toHaveBeenCalledWith(
      MILK,
      expect.objectContaining({ quantity: '3', locationId: FRIDGE }),
    );

    await user.click(
      await screen.findByRole('button', { name: 'Consume Milk in Fridge' }),
    );
    const consumeDialog = await screen.findByRole('dialog', {
      name: 'Consume Milk',
    });
    expect(
      within(consumeDialog)
        .getAllByRole('button')
        .map((button) => button.textContent)
        .slice(-2),
    ).toEqual(['Cancel', 'Consume']);
    const consumeQuantity = screen.getByRole('textbox', {
      name: /Quantity to consume/,
    });
    await user.clear(consumeQuantity);
    await user.type(consumeQuantity, '9');
    await user.click(screen.getByRole('button', { name: 'Consume' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      expect.stringContaining('below zero'),
    );
    await user.clear(consumeQuantity);
    await user.type(consumeQuantity, '1');
    await choose(user, /Consume unit/, 'each (each)');
    await user.click(screen.getByRole('button', { name: 'Consume' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'not a compatible unit',
    );
    await choose(user, /Consume unit/, 'cup (cup)');
    await user.click(screen.getByRole('button', { name: 'Consume' }));
    expect(await screen.findByText('Consumed 1 cup of Milk.')).toBeTruthy();
    expect(api.consumePantryItem).toHaveBeenCalledWith(MILK, {
      quantity: '1',
      unit: 'cup',
    });

    await user.click(
      await screen.findByRole('button', { name: 'Remove Milk in Fridge' }),
    );
    const removeDialog = await screen.findByRole('dialog', {
      name: 'Remove Milk',
    });
    expect(
      within(removeDialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Cancel', 'Remove Milk']);
    await user.click(screen.getByRole('button', { name: 'Remove Milk' }));
    expect(await screen.findByText('Removed Milk.')).toBeTruthy();
    expect(api.deletePantryItem).toHaveBeenCalledWith(MILK);
    expect(screen.queryByText('Milk')).toBeNull();
  });

  it('creates, nests, renames, reorders, and deletes locations without dropping stock', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderPantry(api.client);
    expect(await screen.findByText('Inside Garage')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Manage locations' }));
    await user.type(
      screen.getByRole('textbox', { name: /Name/ }),
      'Spice Cabinet',
    );
    await choose(user, /Parent location/, 'Garage');
    await user.click(screen.getByRole('button', { name: 'Add location' }));
    expect(await screen.findByText('Added Spice Cabinet.')).toBeTruthy();
    expect(api.createPantryLocation).toHaveBeenCalledWith({
      name: 'Spice Cabinet',
      parentId: GARAGE,
    });
    expect(screen.getAllByText('Inside Garage').length).toBeGreaterThan(1);

    await user.click(screen.getByRole('button', { name: 'Manage locations' }));
    await user.click(screen.getByRole('button', { name: 'Move Fridge down' }));
    expect(api.updatePantryLocation).toHaveBeenCalledWith(FRIDGE, {
      sortOrder: 2,
    });
    expect(api.updatePantryLocation).toHaveBeenCalledWith(FREEZER, {
      sortOrder: 1,
    });
    expect(await screen.findByText('Moved Fridge.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Manage locations' }));
    await user.click(screen.getByRole('button', { name: 'Rename Fridge' }));
    const name = screen.getByRole('textbox', { name: /Name/ });
    await user.clear(name);
    await user.type(name, 'Kitchen Fridge');
    await user.click(screen.getByRole('button', { name: 'Save location' }));
    expect(await screen.findByText('Saved Kitchen Fridge.')).toBeTruthy();
    expect(api.updatePantryLocation).toHaveBeenCalledWith(FRIDGE, {
      name: 'Kitchen Fridge',
      parentId: null,
    });

    await user.click(screen.getByRole('button', { name: 'Manage locations' }));
    await user.click(
      screen.getByRole('button', { name: 'Delete Kitchen Fridge' }),
    );
    await user.click(screen.getByRole('button', { name: 'Delete location' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'moveToLocationId',
    );
    expect(screen.getAllByText('Kitchen Fridge').length).toBeGreaterThan(0);

    await choose(user, /Move stock to/, 'Pantry');
    await user.click(screen.getByRole('button', { name: 'Delete location' }));
    expect(await screen.findByText('Deleted Kitchen Fridge.')).toBeTruthy();
    expect(api.deletePantryLocation).toHaveBeenLastCalledWith(FRIDGE, {
      moveToLocationId: PANTRY,
    });
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Kitchen Fridge' }),
    ).toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Pantry' }),
    ).toBeTruthy();
    expect(screen.getByText('Milk')).toBeTruthy();
  });

  it('stays off when the pantry module is disabled and does not load stock', async () => {
    const listPantryItems = vi.fn();
    render(
      <ModulesContext.Provider
        value={{
          modules: [{ ...pantryModule, enabled: false }],
          errorMessage: null,
          loading: false,
          reload: () => undefined,
          applyModule: () => undefined,
          client: stubApiClient({ listPantryItems }),
        }}
      >
        <ModuleScreen moduleId="pantry" />
      </ModulesContext.Provider>,
    );

    expect(await screen.findByText('Pantry is turned off')).toBeTruthy();
    expect(listPantryItems).not.toHaveBeenCalled();
  });
});
