import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

import { userEvent } from '@testing-library/user-event';
import type {
  ApiClient,
  CreateMealPlanEntryRequest,
  MealPlanEntryResponse,
  MealSlotResponse,
  ModuleSummary,
  MoveMealPlanEntryRequest,
  RecipeResponse,
  UpdateMealPlanEntryRequest,
} from '@vita/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModuleScreen } from '../../components/module-screen';
import { ModulesContext } from '../../components/modules-context';
import { stubApiClient } from '../../test/stub-api-client';
import {
  addUtcDays,
  formatDayLabel,
  formatWeekRange,
  utcToday,
  weekStartMonday,
} from './meal-plan-display';
import { NARROW_LAYOUT_QUERY } from './meal-plan-display';
import { MealPlanScreen } from './meal-plan-screen';

const HOUSE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BREAKFAST = '11111111-1111-4111-8111-111111111111';
const LUNCH = '22222222-2222-4222-8222-222222222222';
const DINNER = '33333333-3333-4333-8333-333333333333';
const SNACKS = '44444444-4444-4444-8444-444444444444';
const RECIPE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ENTRY = '55555555-5555-4555-8555-555555555555';
const WEEK_START = '2026-12-21';
const TUESDAY = '2026-12-22';
const WEDNESDAY = '2026-12-23';

const mealPlanModule: ModuleSummary = {
  id: 'meal-planning',
  name: 'Meal planning',
  description: 'Plan meals for the household.',
  version: '0.1.0',
  permissions: ['meal_plan:read', 'meal_plan:write'],
  enabled: true,
  icon: 'calendar',
  categories: ['kitchen'],
  routes: [
    {
      id: 'meal-planning.calendar',
      path: '/meal-plan',
      label: 'Meal plan',
      aliases: ['calendar'],
    },
  ],
};

const recipesModule: ModuleSummary = {
  id: 'recipes',
  name: 'Recipes',
  description: 'Create, edit, and search recipes.',
  version: '0.1.0',
  permissions: ['recipes:read'],
  enabled: true,
  icon: 'book-open',
  categories: ['kitchen'],
};

afterEach(() => {
  expect(window.localStorage.length).toBe(0);
  vi.unstubAllGlobals();
  setNarrow(false);
});

function slot(id: string, name: string, sortOrder: number): MealSlotResponse {
  return {
    id,
    householdId: HOUSE,
    name,
    sortOrder,
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

function recipe(): RecipeResponse {
  return {
    id: RECIPE,
    householdId: HOUSE,
    moduleId: 'recipes',
    title: 'Weeknight chili',
    description: 'A bowl of chili.',
    prepMinutes: 15,
    cookMinutes: 30,
    servings: '4',
    sourceUrl: null,
    unitSystem: null,
    tags: [],
    photo: null,
    ingredients: [],
    steps: [],
    ingredientHeadings: [],
    stepHeadings: [],
    extraTimes: [],
    createdById: null,
    lastCookedAt: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
}

function entry(
  overrides: Partial<MealPlanEntryResponse> = {},
): MealPlanEntryResponse {
  return {
    id: ENTRY,
    householdId: HOUSE,
    date: TUESDAY,
    slotId: DINNER,
    recipeId: RECIPE,
    recipe: {
      id: RECIPE,
      title: 'Weeknight chili',
      servings: '4',
      moduleId: 'recipes',
    },
    title: null,
    servings: '2',
    note: null,
    createdById: null,
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

interface Harness {
  client: ApiClient;
  entries: MealPlanEntryResponse[];
  listMealPlan: ReturnType<typeof vi.fn>;
  createMealPlanEntry: ReturnType<typeof vi.fn>;
  updateMealPlanEntry: ReturnType<typeof vi.fn>;
  moveMealPlanEntry: ReturnType<typeof vi.fn>;
  deleteMealPlanEntry: ReturnType<typeof vi.fn>;
  copyMealPlanWeek: ReturnType<typeof vi.fn>;
}

function harness(
  options: {
    recipesEnabled?: boolean;
    initialEntries?: MealPlanEntryResponse[];
  } = {},
): Harness {
  const slots = [
    slot(BREAKFAST, 'Breakfast', 0),
    slot(LUNCH, 'Lunch', 1),
    slot(DINNER, 'Dinner', 2),
    slot(SNACKS, 'Snacks', 3),
  ];
  const entries = [...(options.initialEntries ?? [entry()])];
  const listMealPlan = vi.fn(async (start: string, end: string) => ({
    start,
    end,
    slots,
    entries: entries.filter((row) => row.date >= start && row.date <= end),
  }));
  const createMealPlanEntry = vi.fn(
    async (input: CreateMealPlanEntryRequest) => {
      const created = entry({
        id: '66666666-6666-4666-8666-666666666666',
        date: input.date,
        slotId: input.slotId,
        recipeId: input.recipeId ?? null,
        recipe:
          input.recipeId === RECIPE
            ? {
                id: RECIPE,
                title: 'Weeknight chili',
                servings: '4',
                moduleId: 'recipes',
              }
            : null,
        title: input.title ?? null,
        servings: String(input.servings ?? '1'),
        note: input.note ?? null,
      });
      entries.push(created);
      return created;
    },
  );
  const updateMealPlanEntry = vi.fn(
    async (id: string, input: UpdateMealPlanEntryRequest) => {
      const index = entries.findIndex((row) => row.id === id);
      const current = entries[index];
      if (current === undefined) {
        throw new Error('Missing meal.');
      }
      const updated = {
        ...current,
        date: input.date ?? current.date,
        slotId: input.slotId ?? current.slotId,
        recipeId:
          input.recipeId === undefined ? current.recipeId : input.recipeId,
        title: input.title === undefined ? current.title : input.title,
        servings:
          input.servings === undefined
            ? current.servings
            : String(input.servings),
        note: input.note === undefined ? current.note : input.note,
      };
      entries[index] = updated;
      return updated;
    },
  );
  const moveMealPlanEntry = vi.fn(
    async (id: string, input: MoveMealPlanEntryRequest) => {
      const index = entries.findIndex((row) => row.id === id);
      const current = entries[index];
      if (current === undefined) {
        throw new Error('Missing meal.');
      }
      const moved = {
        ...current,
        date: input.date ?? current.date,
        slotId: input.slotId ?? current.slotId,
      };
      entries[index] = moved;
      return moved;
    },
  );
  const deleteMealPlanEntry = vi.fn(async (id: string) => {
    const index = entries.findIndex((row) => row.id === id);
    if (index >= 0) {
      entries.splice(index, 1);
    }
  });
  const copyMealPlanWeek = vi.fn(async () => {
    const copied = entry({
      id: '77777777-7777-4777-8777-777777777777',
      date: TUESDAY,
      title: 'Copied chili',
      recipeId: null,
      recipe: null,
    });
    entries.push(copied);
    return {
      sourceWeekStart: addUtcDays(WEEK_START, -7),
      targetWeekStart: WEEK_START,
      copied: [copied],
    };
  });
  const client = stubApiClient({
    listMealPlan,
    createMealPlanEntry,
    updateMealPlanEntry,
    moveMealPlanEntry,
    deleteMealPlanEntry,
    copyMealPlanWeek,
    searchRecipes: async () => ({ recipes: [recipe()] }),
    readWorkspace: async () => ({
      status: 'restored',
      state: {
        schemaVersion: 1,
        destination: '/meal-plan',
        selectedRecordId: null,
        tabs: [],
        filters: { weekStart: WEEK_START, selectedDate: TUESDAY },
        sort: null,
        scroll: null,
      },
    }),
  });
  return {
    client,
    entries,
    listMealPlan,
    createMealPlanEntry,
    updateMealPlanEntry,
    moveMealPlanEntry,
    deleteMealPlanEntry,
    copyMealPlanWeek,
  };
}

function renderPlan(
  client: ApiClient,
  modules: ModuleSummary[] = [mealPlanModule, recipesModule],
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
      <MealPlanScreen module={mealPlanModule} />
    </ModulesContext.Provider>,
  );
}

function setNarrow(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: query === NARROW_LAYOUT_QUERY ? matches : false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

describe('meal plan calendar', () => {
  it('renders the weekly grid, slots, and week navigation', async () => {
    const user = userEvent.setup();
    const api = harness();
    renderPlan(api.client);

    expect(
      await screen.findByRole('heading', { name: 'Meal planning' }),
    ).toBeTruthy();
    expect(screen.getByText(formatWeekRange(WEEK_START))).toBeTruthy();
    expect(
      await screen.findByRole('columnheader', { name: /Mon 21/ }),
    ).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: 'Dinner' })).toBeTruthy();
    expect(screen.getAllByText('Weeknight chili').length).toBeGreaterThan(0);
    expect(api.listMealPlan).toHaveBeenCalledWith(
      WEEK_START,
      '2026-12-27',
      expect.any(AbortSignal),
    );

    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(
      await screen.findByText(formatWeekRange(addUtcDays(WEEK_START, 7))),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(await screen.findByText(formatWeekRange(WEEK_START))).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'This week' }));
    expect(
      await screen.findByText(formatWeekRange(weekStartMonday(utcToday()))),
    ).toBeTruthy();
  });

  it('shows one day at a time on a narrow screen', async () => {
    setNarrow(true);
    const user = userEvent.setup();
    const api = harness();
    renderPlan(api.client);

    expect(
      await screen.findByRole('region', {
        name: `Dinner on ${formatDayLabel(TUESDAY)}`,
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: /Mon 21/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Next day' }));
    expect(await screen.findByText(formatDayLabel(WEDNESDAY))).toBeTruthy();
  });

  it('adds, edits, moves, and removes a meal with buttons', async () => {
    const user = userEvent.setup();
    const api = harness({ initialEntries: [] });
    renderPlan(api.client);

    expect(await screen.findByText('Weeknight chili')).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Add Weeknight chili to plan' }),
    );
    const addSheet = await screen.findByRole('dialog', { name: 'Add to plan' });
    await user.click(
      within(addSheet).getByRole('button', { name: 'Add to plan' }),
    );
    await waitFor(() => {
      expect(api.createMealPlanEntry).toHaveBeenCalled();
    });
    expect(await screen.findByText('Meal added to the plan.')).toBeTruthy();

    await user.click(
      screen.getByRole('button', { name: 'Actions for Weeknight chili' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const editSheet = await screen.findByRole('dialog', { name: 'Edit meal' });
    const servings = within(editSheet).getByLabelText(/Servings/);
    await user.clear(servings);
    await user.type(servings, '3');
    await user.click(
      within(editSheet).getByRole('button', { name: 'Save meal' }),
    );
    await waitFor(() => {
      expect(api.updateMealPlanEntry).toHaveBeenCalledWith(
        '66666666-6666-4666-8666-666666666666',
        expect.objectContaining({
          date: TUESDAY,
          slotId: BREAKFAST,
          servings: '3',
        }),
      );
    });
    expect(await screen.findByText('Meal updated.')).toBeTruthy();

    await user.click(
      screen.getByRole('button', { name: 'Actions for Weeknight chili' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Move' }));
    const moveDialog = await screen.findByRole('dialog', { name: 'Move meal' });
    expect(
      within(moveDialog)
        .getAllByRole('button')
        .map((button) => button.textContent)
        .slice(-2),
    ).toEqual(['Cancel', 'Move meal']);
    await user.click(within(moveDialog).getByRole('button', { name: 'Day' }));
    await user.click(
      await screen.findByRole('option', { name: formatDayLabel(WEDNESDAY) }),
    );
    await user.click(
      within(moveDialog).getByRole('button', { name: 'Move meal' }),
    );
    await waitFor(() => {
      expect(api.moveMealPlanEntry).toHaveBeenCalledWith(
        '66666666-6666-4666-8666-666666666666',
        { date: WEDNESDAY, slotId: BREAKFAST },
      );
    });

    await user.click(
      screen.getByRole('button', { name: 'Actions for Weeknight chili' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    const removeDialog = await screen.findByRole('dialog', {
      name: 'Remove meal',
    });
    expect(
      within(removeDialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Cancel', 'Remove meal']);
    await user.click(screen.getByRole('button', { name: 'Remove meal' }));
    await waitFor(() => {
      expect(api.deleteMealPlanEntry).toHaveBeenCalled();
    });
    expect(await screen.findByText('Removed Weeknight chili.')).toBeTruthy();
  });

  it('adds a free-text meal from a day cell', async () => {
    const user = userEvent.setup();
    const api = harness({ initialEntries: [] });
    renderPlan(api.client);

    expect(
      await screen.findByRole('rowheader', { name: 'Lunch' }),
    ).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Add to Lunch on Tue 22' }),
    );
    await user.type(screen.getByLabelText(/Meal title/), 'Leftover soup');
    const addSheet = await screen.findByRole('dialog', { name: 'Add to plan' });
    await user.click(
      within(addSheet).getByRole('button', { name: 'Add to plan' }),
    );
    await waitFor(() => {
      expect(api.createMealPlanEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          date: TUESDAY,
          slotId: LUNCH,
          title: 'Leftover soup',
        }),
      );
    });
    expect(await screen.findByText('Leftover soup')).toBeTruthy();
  });

  it('adds a recipe and moves an entry through drag-and-drop handlers', async () => {
    const api = harness();
    renderPlan(api.client);

    expect(
      (await screen.findAllByText('Weeknight chili')).length,
    ).toBeGreaterThan(0);
    const recipePanel = screen.getByRole('complementary', { name: 'Recipes' });
    const recipeHandle = within(recipePanel).getByRole('button', {
      name: 'Drag Weeknight chili',
    });
    const lunchCell = document.querySelector(
      `[data-drop-date="${WEDNESDAY}"][data-drop-slot="${LUNCH}"]`,
    );
    expect(lunchCell).toBeTruthy();
    document.elementFromPoint = () => lunchCell;
    fireEvent.pointerDown(recipeHandle, {
      button: 0,
      pointerId: 1,
      clientX: 8,
      clientY: 8,
    });
    fireEvent.pointerUp(recipeHandle, {
      pointerId: 1,
      clientX: 40,
      clientY: 40,
    });
    await waitFor(() => {
      expect(api.createMealPlanEntry).toHaveBeenCalledWith({
        date: WEDNESDAY,
        slotId: LUNCH,
        recipeId: RECIPE,
        servings: '4',
      });
    });
    expect(
      await screen.findByText(
        `Added Weeknight chili to ${formatDayLabel(WEDNESDAY)}.`,
      ),
    ).toBeTruthy();

    const calendar = await screen.findByRole('region', {
      name: 'Meal plan calendar',
    });
    const entryHandle = within(calendar).getAllByRole('button', {
      name: 'Drag Weeknight chili',
    })[0];
    expect(entryHandle).toBeTruthy();
    const dinnerCell = document.querySelector(
      `[data-drop-date="${TUESDAY}"][data-drop-slot="${DINNER}"]`,
    );
    document.elementFromPoint = () => dinnerCell;
    fireEvent.pointerDown(entryHandle!, {
      button: 0,
      pointerId: 2,
      clientX: 8,
      clientY: 8,
    });
    fireEvent.pointerUp(entryHandle!, {
      pointerId: 2,
      clientX: 50,
      clientY: 50,
    });
    await waitFor(() => {
      expect(api.moveMealPlanEntry).toHaveBeenCalled();
    });
  });

  it('copies the previous week and refreshes the calendar', async () => {
    const user = userEvent.setup();
    const api = harness({ initialEntries: [] });
    renderPlan(api.client);

    expect(
      await screen.findByRole('rowheader', { name: 'Dinner' }),
    ).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Copy previous week' }),
    );
    await waitFor(() => {
      expect(api.copyMealPlanWeek).toHaveBeenCalledWith({
        sourceWeekStart: '2026-12-14',
        targetWeekStart: WEEK_START,
      });
    });
    expect(
      await screen.findByText(
        'Copied 1 meal from the previous week. Existing meals on this week were kept.',
      ),
    ).toBeTruthy();
    expect(await screen.findByText('Copied chili')).toBeTruthy();
  });

  it('tells the household when meal planning is turned off', async () => {
    const disabled = { ...mealPlanModule, enabled: false };
    render(
      <ModulesContext.Provider
        value={{
          modules: [disabled, recipesModule],
          errorMessage: null,
          loading: false,
          reload: () => undefined,
          applyModule: () => undefined,
          client: stubApiClient(),
        }}
      >
        <ModuleScreen moduleId="meal-planning" />
      </ModulesContext.Provider>,
    );

    expect(await screen.findByText('Meal planning is turned off')).toBeTruthy();
    expect(
      screen.getByText(
        'An administrator turned this module off for the household. That is not the same as locking it or tucking it away. Turn it on and it will show in the app drawer.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Copy previous week' }),
    ).toBeNull();
  });
});
