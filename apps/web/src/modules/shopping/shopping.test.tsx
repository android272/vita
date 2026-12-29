import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type {
  ApiClient,
  GenerateShoppingListFromMealPlanRequest,
  HouseholdMemberSummary,
  ModuleSummary,
  ShoppingItemCheckInput,
  ShoppingItemCreateInput,
  ShoppingItemResponse,
  ShoppingItemUpdateInput,
  ShoppingListResponse,
} from '@vita/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModuleScreen } from '../../components/module-screen';
import { ModulesContext } from '../../components/modules-context';
import { stubApiClient } from '../../test/stub-api-client';
import { ShoppingScreen } from './shopping-screen';

const HOUSE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LIST = '11111111-1111-4111-8111-111111111111';
const COSTCO = '22222222-2222-4222-8222-222222222222';
const MILK = '33333333-3333-4333-8333-333333333333';
const BREAD = '44444444-4444-4444-8444-444444444444';
const SOAP = '55555555-5555-4555-8555-555555555555';
const APPLES = '66666666-6666-4666-8666-666666666666';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BEA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FRIDGE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const shoppingModule: ModuleSummary = {
  id: 'shopping',
  name: 'Shopping lists',
  description:
    'Build shopping lists. Bought items are added to the pantry by default.',
  version: '0.1.0',
  permissions: ['shopping:read', 'shopping:write'],
  enabled: true,
  icon: 'shopping-cart',
  categories: ['kitchen'],
};

const pantryModule: ModuleSummary = {
  id: 'pantry',
  name: 'Pantry',
  description: 'Track what is in the kitchen.',
  version: '0.1.0',
  permissions: ['pantry:read'],
  enabled: true,
};

const mealPlanModule: ModuleSummary = {
  id: 'meal-planning',
  name: 'Meal planning',
  description: 'Plan meals.',
  version: '0.1.0',
  permissions: ['meal_plan:read'],
  enabled: true,
};

afterEach(() => {
  expect(window.localStorage.length).toBe(0);
});

async function choose(
  user: ReturnType<typeof userEvent.setup>,
  label: string | RegExp,
  option: string,
): Promise<void> {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

function list(id: string, name: string): ShoppingListResponse {
  return {
    id,
    householdId: HOUSE,
    name,
    createdById: ADA,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

function item(
  overrides: Partial<ShoppingItemResponse> &
    Pick<ShoppingItemResponse, 'id' | 'name'>,
): ShoppingItemResponse {
  return {
    householdId: HOUSE,
    listId: LIST,
    foodId: null,
    nameKey: overrides.name.toLowerCase(),
    quantity: null,
    unit: null,
    checked: false,
    checkedBy: null,
    checkedAt: null,
    source: 'MANUAL',
    sourceModule: 'shopping',
    store: null,
    category: null,
    visibility: 'HOUSEHOLD',
    visibleUserIds: [],
    createdBy: ADA,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

interface Harness {
  client: ApiClient;
  lists: ShoppingListResponse[];
  items: Map<string, ShoppingItemResponse[]>;
  addShoppingItem: ReturnType<typeof vi.fn>;
  checkShoppingItem: ReturnType<typeof vi.fn>;
  updateShoppingItem: ReturnType<typeof vi.fn>;
  generateShoppingListFromMealPlan: ReturnType<typeof vi.fn>;
}

function harness(
  options: {
    lists?: ShoppingListResponse[];
    items?: ShoppingItemResponse[];
  } = {},
): Harness {
  const lists = options.lists ?? [
    list(LIST, 'Groceries'),
    list(COSTCO, 'Costco run'),
  ];
  const items = new Map<string, ShoppingItemResponse[]>([
    [
      LIST,
      options.items ?? [
        item({
          id: MILK,
          name: 'Milk',
          store: 'Costco',
          category: 'dairy',
        }),
        item({
          id: BREAD,
          name: 'Bread',
          store: 'Market',
          category: 'bakery',
        }),
        item({
          id: SOAP,
          name: 'Soap',
        }),
        item({
          id: APPLES,
          name: 'Apples',
          store: 'Costco',
          category: 'produce',
          source: 'MEAL_PLAN',
          sourceModule: 'meal-planning',
          visibility: 'PRIVATE',
        }),
      ],
    ],
    [
      COSTCO,
      [
        item({
          id: '77777777-7777-4777-8777-777777777777',
          name: 'Eggs',
          listId: COSTCO,
        }),
      ],
    ],
  ]);
  const members: HouseholdMemberSummary[] = [
    { id: ADA, displayName: 'Ada', role: 'ADMIN' },
    { id: BEA, displayName: 'Bea', role: 'MEMBER' },
  ];

  const addShoppingItem = vi.fn(
    async (listId: string, input: ShoppingItemCreateInput) => {
      const created = item({
        id: crypto.randomUUID(),
        name: input.name,
        listId,
        quantity: input.quantity ?? null,
        unit: input.unit ?? null,
        store:
          input.store ??
          (input.name.toLowerCase() === 'milk' ? 'Costco' : null),
        category: input.category ?? null,
        visibility: input.visibility ?? 'HOUSEHOLD',
        visibleUserIds: [...(input.visibleUserIds ?? [])],
      });
      items.set(listId, [...(items.get(listId) ?? []), created]);
      return created;
    },
  );
  const checkShoppingItem = vi.fn(
    async (id: string, input?: ShoppingItemCheckInput) => {
      void input;
      for (const [listId, rows] of items) {
        const index = rows.findIndex((row) => row.id === id);
        if (index >= 0) {
          const current = rows[index];
          if (current === undefined) {
            break;
          }
          const updated = {
            ...current,
            checked: true,
            checkedBy: ADA,
            checkedAt: '2026-12-24T00:00:00.000Z',
          };
          const next = [...rows];
          next[index] = updated;
          items.set(listId, next);
          return updated;
        }
      }
      throw new Error('Item was not found.');
    },
  );
  const updateShoppingItem = vi.fn(
    async (id: string, input: ShoppingItemUpdateInput) => {
      for (const [listId, rows] of items) {
        const index = rows.findIndex((row) => row.id === id);
        if (index >= 0) {
          const current = rows[index];
          if (current === undefined) {
            break;
          }
          const updated = {
            ...current,
            ...input,
            visibleUserIds: input.visibleUserIds
              ? [...input.visibleUserIds]
              : current.visibleUserIds,
          };
          const next = [...rows];
          next[index] = updated;
          items.set(listId, next);
          return updated;
        }
      }
      throw new Error('Item was not found.');
    },
  );
  const generateShoppingListFromMealPlan = vi.fn(
    async (input: GenerateShoppingListFromMealPlanRequest) => {
      const created = item({
        id: crypto.randomUUID(),
        name: 'Rice',
        listId: input.listId,
        source: 'MEAL_PLAN',
        sourceModule: 'meal-planning',
      });
      items.set(input.listId, [...(items.get(input.listId) ?? []), created]);
      return {
        listId: input.listId,
        start: input.start,
        end: input.end,
        subtractPantry: input.subtractPantry ?? false,
        created: true,
        items: [created],
      };
    },
  );

  const client = stubApiClient({
    listShoppingLists: async () => ({ lists: [...lists] }),
    createShoppingList: async ({ name }) => {
      const created = list('12121212-1212-4121-8121-121212121212', name);
      lists.push(created);
      items.set(created.id, []);
      return created;
    },
    updateShoppingList: async (id, input) => {
      const found = lists.find((entry) => entry.id === id);
      if (found === undefined) {
        throw new Error('List was not found.');
      }
      found.name = input.name;
      return { ...found };
    },
    deleteShoppingList: async (id) => {
      const index = lists.findIndex((entry) => entry.id === id);
      if (index >= 0) {
        lists.splice(index, 1);
      }
    },
    listShoppingItems: async (listId) => ({
      items: [...(items.get(listId) ?? [])],
    }),
    addShoppingItem,
    updateShoppingItem,
    checkShoppingItem,
    uncheckShoppingItem: async (id) => {
      for (const [listId, rows] of items) {
        const index = rows.findIndex((row) => row.id === id);
        if (index >= 0) {
          const current = rows[index];
          if (current === undefined) {
            break;
          }
          const updated = {
            ...current,
            checked: false,
            checkedBy: null,
            checkedAt: null,
          };
          const next = [...rows];
          next[index] = updated;
          items.set(listId, next);
          return updated;
        }
      }
      throw new Error('Item was not found.');
    },
    clearCheckedShoppingItems: async (listId) => {
      const rows = items.get(listId) ?? [];
      const clearedIds = rows.filter((row) => row.checked).map((row) => row.id);
      items.set(
        listId,
        rows.filter((row) => !row.checked),
      );
      return { clearedIds };
    },
    generateShoppingListFromMealPlan,
    listHouseholdMembers: async () => ({ members }),
    listPantryLocations: async () => ({
      locations: [
        {
          id: FRIDGE,
          householdId: HOUSE,
          name: 'Fridge',
          sortOrder: 0,
          parentId: null,
          createdById: null,
          createdAt: '2026-12-22T00:00:00.000Z',
          updatedAt: '2026-12-22T00:00:00.000Z',
        },
      ],
      tree: [],
    }),
  });

  return {
    client,
    lists,
    items,
    addShoppingItem,
    checkShoppingItem,
    updateShoppingItem,
    generateShoppingListFromMealPlan,
  };
}

function renderShopping(
  client: ApiClient,
  modules: ModuleSummary[] = [shoppingModule, pantryModule, mealPlanModule],
): void {
  render(
    <ModulesContext.Provider
      value={{
        modules,
        errorMessage: null,
        loading: false,
        reload: () => undefined,
        applyModule: () => undefined,
        client,
      }}
    >
      <ShoppingScreen module={shoppingModule} />
    </ModulesContext.Provider>,
  );
}

describe('shopping list screen', () => {
  it('switches lists and creates a new list', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderShopping(api.client);

    expect(await screen.findByText('Milk')).toBeTruthy();
    await choose(user, 'Shopping list', 'Costco run');
    expect(await screen.findByText('Eggs')).toBeTruthy();
    expect(screen.queryByText('Milk')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'New list' }));
    const createDialog = await screen.findByRole('dialog', {
      name: 'New shopping list',
    });
    expect(
      within(createDialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Cancel', 'Create list']);
    await user.type(
      screen.getByRole('textbox', { name: /List name/ }),
      'Pharmacy',
    );
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Created Pharmacy.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Shopping list' }).textContent,
    ).toContain('Pharmacy');
  });

  it('quick-adds an item with only a name', async () => {
    const user = userEvent.setup();
    const api = harness({ items: [] });
    renderShopping(api.client);

    expect(await screen.findByText('This list is empty')).toBeTruthy();
    expect(screen.queryByText('(required)')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Add item' })).toHaveProperty(
      'required',
      true,
    );
    await user.type(screen.getByRole('textbox', { name: /Add item/ }), 'Oats');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Added Oats.')).toBeTruthy();
    expect(api.addShoppingItem).toHaveBeenCalledWith(LIST, { name: 'Oats' });
    expect(screen.getByText('Oats')).toBeTruthy();
  });

  it('checks items off, sorts them to the bottom, and clears checked items', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderShopping(api.client);

    expect(await screen.findByText('Milk')).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: 'Milk' }));
    expect(await screen.findByText('Checked off Milk.')).toBeTruthy();
    expect(api.checkShoppingItem).toHaveBeenCalled();
    const names = screen
      .getAllByRole('checkbox')
      .map((box) => box.closest('label')?.textContent ?? '');
    expect(names.at(-1)).toBe('Milk');
    expect(screen.getByText('Costco · dairy · Checked')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Clear checked' }));
    const clearDialog = await screen.findByRole('dialog', {
      name: 'Clear checked items',
    });
    expect(
      within(clearDialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Cancel', 'Clear checked items']);
    await user.click(
      screen.getByRole('button', { name: 'Clear checked items' }),
    );
    expect(await screen.findByText('Cleared 1 checked item.')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Milk' })).toBeNull();
  });

  it('groups by store or category and filters to one store', async () => {
    const user = userEvent.setup();
    renderShopping(harness().client);

    expect(await screen.findByText('Milk')).toBeTruthy();
    await choose(user, 'Group items', 'By store');
    expect(screen.getByRole('heading', { name: 'Costco' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Market' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'No store' })).toBeTruthy();

    await choose(user, 'Group items', 'By category');
    expect(screen.getByRole('heading', { name: 'dairy' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Unsorted' })).toBeTruthy();

    await choose(user, 'Store filter', 'Costco');
    expect(screen.getByText('Milk')).toBeTruthy();
    expect(screen.getByText('Apples')).toBeTruthy();
    expect(screen.queryByText('Bread')).toBeNull();
    expect(screen.queryByText('Soap')).toBeNull();
  });

  it('sets a preferred store and shows the learned default on a later add', async () => {
    const user = userEvent.setup();
    const api = harness({
      items: [item({ id: MILK, name: 'Milk' })],
    });
    renderShopping(api.client);

    expect(await screen.findByText('Milk')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Edit Milk' }));
    const store = screen.getByRole('textbox', { name: /Preferred store/ });
    await user.clear(store);
    await user.type(store, 'Costco');
    await user.click(screen.getByRole('button', { name: 'Save item' }));
    expect(await screen.findByText('Saved Milk.')).toBeTruthy();
    expect(api.updateShoppingItem).toHaveBeenCalledWith(
      MILK,
      expect.objectContaining({ store: 'Costco' }),
    );

    await user.type(screen.getByRole('textbox', { name: /Add item/ }), 'Milk');
    expect(
      await screen.findByText('Household default store: Costco'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Added Milk. Store: Costco.')).toBeTruthy();
  });

  it('sets visibility and shows indicators for private and selected items', async () => {
    const user = userEvent.setup();
    const api = harness({
      items: [
        item({ id: MILK, name: 'Milk' }),
        item({
          id: SOAP,
          name: 'Soap',
          visibility: 'SELECTED_USERS',
          visibleUserIds: [BEA],
        }),
      ],
    });
    renderShopping(api.client);

    expect(await screen.findByText('Selected members')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Optional details' }));
    await choose(user, /Visibility/, 'Private');
    await user.type(screen.getByRole('textbox', { name: /Add item/ }), 'Gift');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Added Gift.')).toBeTruthy();
    expect(api.addShoppingItem).toHaveBeenCalledWith(
      LIST,
      expect.objectContaining({ name: 'Gift', visibility: 'PRIVATE' }),
    );
    expect(screen.getByText('Private')).toBeTruthy();

    await choose(user, /Visibility/, 'Selected members');
    await user.click(screen.getByRole('checkbox', { name: 'Bea' }));
    await user.type(screen.getByRole('textbox', { name: /Add item/ }), 'Note');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => {
      expect(api.addShoppingItem).toHaveBeenCalledWith(
        LIST,
        expect.objectContaining({
          name: 'Note',
          visibility: 'SELECTED_USERS',
          visibleUserIds: [BEA],
        }),
      );
    });
  });

  it('generates items from a meal plan date range', async () => {
    const user = userEvent.setup();
    const api = harness({ items: [] });
    renderShopping(api.client);

    expect(await screen.findByText('This list is empty')).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Generate from meal plan' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Generate from meal plan',
    });
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((button) => button.textContent)
        .slice(-2),
    ).toEqual(['Cancel', 'Generate list']);
    await user.click(
      within(dialog).getByRole('button', { name: 'Generate list' }),
    );
    expect(
      await screen.findByText('Added 1 item from the meal plan to Groceries.'),
    ).toBeTruthy();
    expect(api.generateShoppingListFromMealPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        listId: LIST,
        subtractPantry: false,
      }),
    );
    expect(screen.getByText('Rice')).toBeTruthy();
    expect(screen.getByText('meal-planning')).toBeTruthy();
  });

  it('passes restock skip and location when checking an item off', async () => {
    const user = userEvent.setup();
    const api = harness({
      items: [item({ id: MILK, name: 'Milk' })],
    });
    renderShopping(api.client);

    expect(await screen.findByText('Milk')).toBeTruthy();
    await choose(user, 'Restock location', 'Fridge');
    await user.click(screen.getByRole('checkbox', { name: 'Milk' }));
    await waitFor(() => {
      expect(api.checkShoppingItem).toHaveBeenCalledWith(MILK, {
        restockRequested: true,
        locationId: FRIDGE,
      });
    });
  });

  it('stays off when shopping is disabled and does not load lists', async () => {
    const listShoppingLists = vi.fn();
    render(
      <ModulesContext.Provider
        value={{
          modules: [{ ...shoppingModule, enabled: false }],
          errorMessage: null,
          loading: false,
          reload: () => undefined,
          applyModule: () => undefined,
          client: stubApiClient({ listShoppingLists }),
        }}
      >
        <ModuleScreen moduleId="shopping" />
      </ModulesContext.Provider>,
    );

    expect(
      await screen.findByText('Shopping lists is turned off'),
    ).toBeTruthy();
    expect(listShoppingLists).not.toHaveBeenCalled();
  });
});
