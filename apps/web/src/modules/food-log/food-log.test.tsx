import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import {
  ApiClientError,
  type ApiClient,
  type AuthProfile,
  type FoodLogEntryResponse,
  type FoodLogTotalsResponse,
  type FoodLogUpdateInput,
  type FoodLogWriteInput,
  type HouseholdMemberSummary,
  type ModuleSummary,
} from '@vita/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModulesContext } from '../../components/modules-context';
import { stubApiClient } from '../../test/stub-api-client';
import { formatDayLabel, utcToday } from './food-log-display';
import { FoodLogScreen } from './food-log-screen';

const HOUSE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BEA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CAM = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OATS = '11111111-1111-4111-8111-111111111111';
const SNACK = '22222222-2222-4222-8222-222222222222';
const BEA_ENTRY = '33333333-3333-4333-8333-333333333333';
const TODAY = utcToday();

const foodLogModule: ModuleSummary = {
  id: 'food-log',
  name: 'Food log',
  description: 'Record what each household member eats.',
  version: '0.1.0',
  permissions: ['food_log:read', 'food_log:write'],
  enabled: true,
  icon: 'utensils',
  categories: ['kitchen'],
};

const recipesModule: ModuleSummary = {
  id: 'recipes',
  name: 'Recipes',
  description: 'Create, edit, and search recipes.',
  version: '0.1.0',
  permissions: ['recipes:read'],
  enabled: true,
};

afterEach(() => {
  expect(window.localStorage.length).toBe(0);
});

function profile(): AuthProfile {
  return {
    user: {
      id: ADA,
      email: null,
      username: 'ada',
      displayName: 'Ada',
      role: 'MEMBER',
      active: true,
    },
    activeHousehold: { id: HOUSE, name: 'Home' },
    householdRole: 'MEMBER',
    memberships: [
      {
        id: 'member-ada',
        userId: ADA,
        householdId: HOUSE,
        role: 'MEMBER',
      },
    ],
  };
}

function members(): HouseholdMemberSummary[] {
  return [
    { id: ADA, displayName: 'Ada', role: 'MEMBER' },
    { id: BEA, displayName: 'Bea', role: 'MEMBER' },
    { id: CAM, displayName: 'Cam', role: 'MEMBER' },
  ];
}

function oats(
  overrides: Partial<FoodLogEntryResponse> = {},
): FoodLogEntryResponse {
  return {
    id: OATS,
    householdId: HOUSE,
    userId: ADA,
    eatenAt: `${TODAY}T08:15:00.000Z`,
    recipeId: null,
    recipe: null,
    foodId: null,
    food: null,
    title: 'Oats',
    servings: null,
    quantity: null,
    unit: null,
    photo: null,
    note: null,
    nutrition: {
      status: 'complete',
      source: 'food',
      nutrients: [
        {
          code: 'calories',
          name: 'Calories',
          unit: 'kcal',
          amount: 300,
          status: 'complete',
          displayTier: 'core',
          parentCode: null,
          displayOrder: 10,
        },
      ],
      issues: [],
    },
    createdAt: `${TODAY}T08:15:00.000Z`,
    updatedAt: `${TODAY}T08:15:00.000Z`,
    ...overrides,
  };
}

function totalsFor(
  userId: string,
  entries: readonly FoodLogEntryResponse[],
): FoodLogTotalsResponse {
  const missingEntryIds = entries
    .filter((entry) => entry.nutrition.status === 'missing')
    .map((entry) => entry.id);
  const partialEntryIds = entries
    .filter((entry) => entry.nutrition.status === 'partial')
    .map((entry) => entry.id);
  const nutrients = entries.flatMap((entry) => entry.nutrition.nutrients);
  const energy = nutrients
    .filter((nutrient) => nutrient.code === 'calories')
    .reduce((sum, nutrient) => sum + nutrient.amount, 0);
  return {
    date: TODAY,
    userId,
    status:
      entries.length === 0
        ? 'complete'
        : missingEntryIds.length === entries.length
          ? 'missing'
          : missingEntryIds.length > 0 || partialEntryIds.length > 0
            ? 'partial'
            : 'complete',
    nutrients:
      energy === 0
        ? []
        : [
            {
              code: 'calories',
              name: 'Calories',
              unit: 'kcal',
              amount: energy,
              status: 'complete',
              displayTier: 'core',
              parentCode: null,
              displayOrder: 10,
            },
          ],
    entries: entries.map((entry) => ({
      id: entry.id,
      title: entry.title,
      status: entry.nutrition.status,
      issues: entry.nutrition.issues,
    })),
    missingEntryIds,
    partialEntryIds,
  };
}

interface Harness {
  client: ApiClient;
  entries: FoodLogEntryResponse[];
  createFoodLogEntry: ReturnType<typeof vi.fn>;
  updateFoodLogEntry: ReturnType<typeof vi.fn>;
  deleteFoodLogEntry: ReturnType<typeof vi.fn>;
  getFoodLogTotals: ReturnType<typeof vi.fn>;
}

function harness(
  options: {
    initialEntries?: FoodLogEntryResponse[];
    sharedUserIds?: readonly string[];
  } = {},
): Harness {
  const entries = [...(options.initialEntries ?? [oats()])];
  const shared = new Set(options.sharedUserIds ?? [BEA]);
  const listFoodLog = vi.fn(async (query?: { userId?: string }) => {
    const userId = query?.userId ?? ADA;
    if (userId !== ADA && !shared.has(userId)) {
      return { entries: [] };
    }
    return {
      entries: entries.filter((entry) => entry.userId === userId),
    };
  });
  const getFoodLogTotals = vi.fn(
    async (query: { date: string; userId?: string }) => {
      const userId = query.userId ?? ADA;
      if (userId !== ADA && !shared.has(userId)) {
        throw new ApiClientError(
          'GET /food-log/totals failed (404): Food log entry was not found.',
          { status: 404, url: 'http://127.0.0.1:3001/food-log/totals' },
        );
      }
      return totalsFor(
        userId,
        entries.filter((entry) => entry.userId === userId),
      );
    },
  );
  const createFoodLogEntry = vi.fn(async (input: FoodLogWriteInput) => {
    const created = oats({
      id: SNACK,
      eatenAt: input.eatenAt,
      title: input.title ?? 'Logged food',
      userId: input.userId ?? ADA,
      nutrition:
        input.recipeId !== undefined && input.recipeId !== null
          ? oats().nutrition
          : {
              status: 'missing',
              source: 'free-text',
              nutrients: [],
              issues: [],
            },
    });
    entries.push(created);
    return created;
  });
  const updateFoodLogEntry = vi.fn(
    async (id: string, input: FoodLogUpdateInput) => {
      const index = entries.findIndex((entry) => entry.id === id);
      const current = entries[index];
      if (current === undefined) {
        throw new Error('Missing entry.');
      }
      const updated = {
        ...current,
        title: input.title === undefined ? current.title : input.title,
        eatenAt: input.eatenAt ?? current.eatenAt,
        note: input.note === undefined ? current.note : input.note,
      };
      entries[index] = updated;
      return updated;
    },
  );
  const deleteFoodLogEntry = vi.fn(async (id: string) => {
    const index = entries.findIndex((entry) => entry.id === id);
    if (index >= 0) {
      entries.splice(index, 1);
    }
  });
  const client = stubApiClient({
    me: async () => profile(),
    listHouseholdMembers: async () => ({ members: members() }),
    listFoodLog,
    getFoodLogTotals,
    createFoodLogEntry,
    updateFoodLogEntry,
    deleteFoodLogEntry,
    searchRecipes: async () => ({ recipes: [] }),
    searchFoods: async () => ({
      query: '',
      source: null,
      limit: 8,
      offset: 0,
      total: 0,
      foods: [],
    }),
  });
  return {
    client,
    entries,
    createFoodLogEntry,
    updateFoodLogEntry,
    deleteFoodLogEntry,
    getFoodLogTotals,
  };
}

function renderLog(client: ApiClient): void {
  render(
    <ModulesContext.Provider
      value={{
        modules: [foodLogModule, recipesModule],
        errorMessage: null,
        loading: false,
        reload: () => undefined,
        applyModule: () => undefined,
        client,
      }}
    >
      <FoodLogScreen module={foodLogModule} />
    </ModulesContext.Provider>,
  );
}

async function chooseMember(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Household member' }));
  await user.click(await screen.findByRole('option', { name }));
}

describe('food log screen', () => {
  it('shows the signed-in day, grouped entries, and daily totals', async () => {
    const api = harness();
    renderLog(api.client);

    expect(
      await screen.findByRole('heading', { name: 'Food log' }),
    ).toBeTruthy();
    expect(screen.getByText(formatDayLabel(TODAY))).toBeTruthy();
    expect(await screen.findByText('Oats')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '08:15' })).toBeTruthy();
    expect(
      screen.getByRole('region', { name: 'Nutrition Facts' }),
    ).toBeTruthy();
    expect(screen.getByText('300 kcal')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Household member' }).textContent,
    ).toContain('Ada (you)');
  });

  it('adds, edits, and deletes an entry and updates totals with a partial note', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderLog(api.client);

    expect(await screen.findByText('Oats')).toBeTruthy();
    expect(screen.queryByText(/partial/i)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Add entry' }));
    const addSheet = await screen.findByRole('dialog', { name: 'Add entry' });
    await user.click(within(addSheet).getByRole('tab', { name: 'Free text' }));
    await user.type(
      within(addSheet).getByLabelText(/What was eaten/),
      'Mystery snack',
    );
    await user.click(
      within(addSheet).getByRole('button', { name: 'Add entry' }),
    );
    await waitFor(() => {
      expect(api.createFoodLogEntry).toHaveBeenCalled();
    });
    expect(await screen.findByText('Mystery snack')).toBeTruthy();
    expect(
      await screen.findByRole('note', { name: 'Partial nutrition' }),
    ).toBeTruthy();
    expect(screen.getByText(/incomplete/i)).toBeTruthy();
    expect(api.getFoodLogTotals.mock.calls.length).toBeGreaterThan(1);

    await user.click(
      screen.getByRole('button', { name: 'Actions for Mystery snack' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const editSheet = await screen.findByRole('dialog', { name: 'Edit entry' });
    const title = within(editSheet).getByLabelText(/What was eaten/);
    await user.clear(title);
    await user.type(title, 'Toast');
    await user.click(
      within(editSheet).getByRole('button', { name: 'Save entry' }),
    );
    await waitFor(() => {
      expect(api.updateFoodLogEntry).toHaveBeenCalled();
    });
    expect(await screen.findByText('Toast')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Actions for Toast' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete entry' });
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Cancel', 'Delete entry']);
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete entry' }),
    );
    await waitFor(() => {
      expect(api.deleteFoodLogEntry).toHaveBeenCalledWith(SNACK);
    });
    expect(await screen.findByText('Entry deleted.')).toBeTruthy();
    expect(screen.queryByText('Toast')).toBeNull();
    expect(
      screen.queryByRole('note', { name: 'Partial nutrition' }),
    ).toBeNull();
    expect(screen.getByText('300 kcal')).toBeTruthy();
  });

  it('switches to a shared member and hides an unshared member without leaking entries', async () => {
    const user = userEvent.setup();
    const api = harness({
      initialEntries: [
        oats(),
        oats({
          id: BEA_ENTRY,
          userId: BEA,
          title: 'Bea stew',
          eatenAt: `${TODAY}T19:00:00.000Z`,
        }),
        oats({
          id: '44444444-4444-4444-8444-444444444444',
          userId: CAM,
          title: 'Cam secret meal',
        }),
      ],
      sharedUserIds: [BEA],
    });
    renderLog(api.client);

    expect(await screen.findByText('Oats')).toBeTruthy();
    await chooseMember(user, 'Bea');
    expect(await screen.findByText('Bea stew')).toBeTruthy();
    expect(screen.queryByText('Oats')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add entry' })).toBeNull();

    await chooseMember(user, 'Cam');
    expect(
      await screen.findByText('This food log is not available'),
    ).toBeTruthy();
    expect(screen.queryByText('Cam secret meal')).toBeNull();
    expect(screen.queryByText('Bea stew')).toBeNull();
    expect(screen.queryByText('300 kcal')).toBeNull();
  });
});
