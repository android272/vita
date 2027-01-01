import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import {
  ApiClientError,
  scaleServings,
  type ApiClient,
  type ModuleSummary,
  type ModuleUnitSystemDetail,
  type RecipeNutritionResponse,
  type RecipeResponse,
  type RecipeSearchInput,
} from '@vita/core';
import { displayQuantity, formatQuantity } from '@vita/units';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ModulesContext } from '../../components/modules-context';
import { UnsavedWorkProvider } from '../../components/unsaved-work';
import { stubApiClient } from '../../test/stub-api-client';
import { RecipeDetailScreen } from './recipe-detail';
import { formatLastCooked } from './recipe-display';
import { RecipesScreen } from './recipe-list';

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/recipes',
  useRouter: () => ({ push: navigation.push, replace: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const RECIPE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CRUST_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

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

function metricSettings(): ModuleUnitSystemDetail {
  return {
    id: 'recipes',
    override: null,
    instanceDefault: 'METRIC',
    effective: 'METRIC',
    defaults: { volume: 'METRIC', weight: 'METRIC', length: 'METRIC' },
    overrides: { volume: null, weight: null, length: null },
    effectiveSystems: { volume: 'METRIC', weight: 'METRIC', length: 'METRIC' },
  };
}

function recipe(overrides: Partial<RecipeResponse> = {}): RecipeResponse {
  return {
    id: RECIPE_ID,
    householdId: 'home',
    moduleId: 'recipes',
    title: 'Weeknight chili',
    description: 'A bowl of chili.',
    prepMinutes: 15,
    cookMinutes: 30,
    servings: '4',
    sourceUrl: 'https://example.com/chili',
    unitSystem: null,
    tags: ['spicy'],
    photo: {
      id: 'photo-1',
      mimeType: 'image/jpeg',
      byteSize: 12,
      status: 'READY',
      hasThumbnail: true,
      contentUrl: 'http://127.0.0.1:3001/files/photo-1/content',
      thumbnailUrl: 'http://127.0.0.1:3001/files/photo-1/thumbnail',
    },
    ingredients: [
      {
        id: 'flour',
        position: 0,
        quantity: '1',
        quantityDisplay: '1',
        quantityFormat: 'decimal',
        quantityNumerator: '1',
        quantityDenominator: '1',
        unit: 'cup',
        foodId: 'food-flour',
        name: 'flour',
        note: null,
      },
      {
        id: 'garlic',
        position: 1,
        quantity: '2',
        quantityDisplay: '2',
        quantityFormat: 'decimal',
        quantityNumerator: '2',
        quantityDenominator: '1',
        unit: 'clove',
        foodId: null,
        name: 'garlic',
        note: null,
      },
      {
        id: 'parsley',
        position: 2,
        quantity: '1',
        quantityDisplay: '1',
        quantityFormat: 'decimal',
        quantityNumerator: '1',
        quantityDenominator: '1',
        unit: 'bunch',
        foodId: null,
        name: 'parsley',
        note: null,
      },
    ],
    steps: [
      { id: 'step-1', position: 0, text: 'Chop the garlic.' },
      { id: 'step-2', position: 1, text: 'Simmer the chili.' },
    ],
    ingredientHeadings: [],
    stepHeadings: [],
    extraTimes: [],
    createdById: null,
    lastCookedAt: null,
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

function nutrition(
  overrides: Partial<RecipeNutritionResponse> = {},
): RecipeNutritionResponse {
  return {
    recipeId: RECIPE_ID,
    storedServings: '4',
    servings: '4',
    servingsSource: 'stored',
    status: 'complete',
    perRecipe: [
      {
        code: 'calories',
        name: 'Calories',
        unit: 'kcal',
        amount: 200,
        status: 'complete',
        excludedIngredientIds: [],
        displayTier: 'core',
        parentCode: null,
        displayOrder: 10,
      },
    ],
    perServing: [
      {
        code: 'calories',
        name: 'Calories',
        unit: 'kcal',
        amount: 50,
        status: 'complete',
        excludedIngredientIds: [],
        displayTier: 'core',
        parentCode: null,
        displayOrder: 10,
      },
    ],
    ingredients: [],
    issues: [],
    ...overrides,
  };
}

function renderWithModules(
  ui: ReactNode,
  client: ApiClient,
  module: ModuleSummary = recipesModule,
): void {
  render(
    <UnsavedWorkProvider>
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
        {ui}
      </ModulesContext.Provider>
    </UnsavedWorkProvider>,
  );
}

function expectIngredientBullet(item: Element | null): void {
  expect(item).toBeTruthy();
  const bullet = item?.querySelector(':scope > [aria-hidden="true"]');
  expect(bullet).toBeTruthy();
  expect(bullet?.className).toContain('rounded-full');
  expect(bullet?.className).toContain('bg-foreground');
  expect(bullet?.className).toContain('size-2');
  expect(bullet?.textContent).toBe('');
}

function expectHeadingHasNoBullet(name: string): void {
  const heading = screen.getByRole('heading', { name });
  expect(heading.querySelector('[aria-hidden="true"]')).toBeNull();
  expect(heading.tagName === 'H3' || heading.tagName === 'H4').toBe(true);
}

function expectIngredientListsHaveBullets(): void {
  const ingredientSection = screen.getByRole('region', {
    name: 'Ingredients',
  });
  const lists = ingredientSection.querySelectorAll('ul');
  expect(lists.length).toBeGreaterThan(0);
  for (const list of lists) {
    expect(list.className).toContain('gap-3');
    expect(list.className).toContain('pl-5');
    const items = list.querySelectorAll<HTMLLIElement>(':scope > li');
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.className).toContain('leading-7');
      expectIngredientBullet(item);
    }
  }
}

function follows(first: Element, second: Element): boolean {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

function kitchenQuantity(
  amount: number,
  unit: 'cup',
  system: 'IMPERIAL' | 'METRIC',
): string {
  return formatQuantity(displayQuantity({ amount, unit }, system), {
    style: 'name',
  });
}

describe('recipe list', () => {
  it('searches by text, tag, and max total time against the API', async () => {
    const user = userEvent.setup();
    const chili = recipe();
    const bread = recipe({
      id: OTHER_ID,
      title: 'Sandwich bread',
      tags: ['baking'],
      prepMinutes: 20,
      cookMinutes: 40,
      photo: null,
      servings: '1',
    });
    const searchRecipes = vi.fn(async (input: RecipeSearchInput = {}) => {
      const recipes = [chili, bread].filter((item) => {
        if (
          input.q !== undefined &&
          !item.title.toLowerCase().includes(input.q.toLowerCase())
        ) {
          return false;
        }
        if (
          input.tag !== undefined &&
          !item.tags.some(
            (tag) => tag.toLowerCase() === input.tag?.toLowerCase(),
          )
        ) {
          return false;
        }
        if (input.maxTotalMinutes !== undefined) {
          const total =
            (item.prepMinutes ?? 0) +
            (item.cookMinutes ?? 0) +
            (item.extraTimes ?? []).reduce(
              (sum, extraTime) => sum + extraTime.minutes,
              0,
            );
          if (total > input.maxTotalMinutes) {
            return false;
          }
        }
        return true;
      });
      return { recipes };
    });
    renderWithModules(
      <RecipesScreen module={recipesModule} />,
      stubApiClient({ searchRecipes }),
    );

    expect(
      await screen.findByRole('link', { name: /Weeknight chili/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'New recipe' }).getAttribute('href'),
    ).toBe('/recipes/new');
    const breadLink = screen.getByRole('link', { name: /Sandwich bread/ });
    expect(breadLink.textContent).toContain('No photo');
    expect(breadLink.textContent).toContain('1 hr');
    expect(breadLink.textContent).toContain('1 serving');
    const chiliLink = screen.getByRole('link', { name: /Weeknight chili/ });
    expect(chiliLink.textContent).toContain('45 min');
    expect(chiliLink.textContent).toContain('4 servings');
    expect(chiliLink.textContent).toContain('spicy');
    expect(chiliLink.querySelector('img')?.getAttribute('src')).toBe(
      'http://127.0.0.1:3001/files/photo-1/thumbnail',
    );

    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'chili');
    await user.type(screen.getByRole('textbox', { name: 'Tag' }), 'spicy');
    await user.type(
      screen.getByRole('textbox', { name: 'Max total time' }),
      '45',
    );
    await user.click(screen.getByRole('button', { name: 'Search recipes' }));

    await waitFor(() => {
      expect(searchRecipes).toHaveBeenCalledWith(
        { q: 'chili', tag: 'spicy', maxTotalMinutes: 45 },
        expect.any(AbortSignal),
      );
    });
    expect(
      await screen.findByRole('link', { name: /Weeknight chili/ }),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Sandwich bread/ })).toBeNull();
  });
});

describe('recipe detail', () => {
  it('shows the recipe source and no ingredient data source', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Weeknight chili' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Source' }).getAttribute('href'),
    ).toBe('https://example.com/chili');
    expect(screen.queryByText(/USDA/)).toBeNull();
    expect(screen.queryByText(/FoodData Central/)).toBeNull();
    expect(screen.queryByText(/Canadian Nutrient File/)).toBeNull();
    expect(screen.queryByText(/Open Food Facts/)).toBeNull();
    expect(screen.queryByText(/Open Database License/)).toBeNull();
    expect(screen.queryByText(/ingredient data source/i)).toBeNull();
    expect(screen.getByText('flour')).toBeTruthy();
    expect(
      await screen.findByRole('region', { name: 'Nutrition Facts' }),
    ).toBeTruthy();
    expect(screen.queryByText(/USDA/)).toBeNull();
    expect(screen.queryByText(/FoodData Central/)).toBeNull();
    expect(screen.queryByText(/Canadian Nutrient File/)).toBeNull();
    expect(screen.queryByText(/Open Food Facts/)).toBeNull();
    expect(screen.queryByText(/Open Database License/)).toBeNull();
  });

  it('shows extra times alongside prep and cook and includes them in the total', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            extraTimes: [
              { id: 'marinate', position: 0, name: 'Marinate', minutes: 20 },
              { id: 'rest', position: 1, name: 'Rest', minutes: 10 },
            ],
          }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(await screen.findByText('Marinate')).toBeTruthy();
    expect(screen.getByText('Rest')).toBeTruthy();
    expect(screen.getByText('20 min')).toBeTruthy();
    expect(screen.getByText('10 min')).toBeTruthy();
    expect(screen.getByText('1 hr 15 min')).toBeTruthy();
    const timeline = screen.getByRole('list', { name: 'Times and servings' });
    expect(
      [...timeline.querySelectorAll('li')].map(
        (item) => item.querySelector('p')?.textContent,
      ),
    ).toEqual(['Prep', 'Cook', 'Marinate', 'Rest', 'Total', 'Servings']);
  });

  it('omits missing times from the timeline', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            prepMinutes: 15,
            cookMinutes: null,
            extraTimes: [],
          }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    const partial = await screen.findByRole('list', {
      name: 'Times and servings',
    });
    expect(partial.textContent).toContain('Prep');
    expect(partial.textContent).not.toContain('Cook');
    expect(partial.textContent).toContain('Total');
    expect(
      partial.querySelectorAll('[data-timeline-connector]').length,
    ).toBeGreaterThan(0);
    expect(partial.textContent).not.toContain('Not set');
  });

  it('shows only servings without a connecting line when a recipe has no times', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            prepMinutes: null,
            cookMinutes: null,
            extraTimes: [],
          }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    const timeline = await screen.findByRole('list', {
      name: 'Times and servings',
    });
    expect(
      [...timeline.querySelectorAll('li')].map(
        (item) => item.querySelector('p')?.textContent,
      ),
    ).toEqual(['Servings']);
    expect(timeline.querySelector('[data-timeline-connector]')).toBeNull();
    expect(timeline.textContent).not.toContain('Prep');
    expect(timeline.textContent).not.toContain('Cook');
    expect(timeline.textContent).not.toContain('Total');
    expect(
      screen.getByRole('button', { name: 'Increase servings' }),
    ).toBeTruthy();
  });

  it('scales ingredient quantities and nutrition when servings change', async () => {
    const user = userEvent.setup();
    const loaded = recipe({ unitSystem: 'IMPERIAL' });
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => loaded,
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Weeknight chili' }),
    ).toBeTruthy();
    expect(document.querySelector('img')?.getAttribute('src')).toBe(
      loaded.photo?.contentUrl,
    );
    expect(screen.getByText('1 cup')).toBeTruthy();
    expect(
      screen.getByRole('region', { name: 'Nutrition Facts' }),
    ).toBeTruthy();
    expect(screen.getByText('50 kcal')).toBeTruthy();
    expect(screen.getByText('200 kcal')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    await user.click(screen.getByRole('button', { name: 'Increase servings' }));

    const scaled = scaleServings({
      fromServings: '4',
      toServings: '8',
      lines: [{ id: 'flour', quantity: '1' }],
    });
    expect(scaled.lines[0]?.quantity).toBe('2');
    expect(await screen.findByText('2 cups')).toBeTruthy();
    expect(screen.getByText('4 cloves')).toBeTruthy();
    expect(screen.getByText('2 bunch')).toBeTruthy();
    expect(screen.getByText('Shown as entered.')).toBeTruthy();
    expect(screen.getByText('50 kcal')).toBeTruthy();
    expect(screen.getByText('400 kcal')).toBeTruthy();
    const status = screen.getByText('Showing amounts for 8 servings.');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.className).toContain('sr-only');
    expect(
      screen.queryByText('Amounts are scaled from 4 servings.'),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Reset to 4 servings' }),
    ).toBeTruthy();
  });

  it('resets scaled servings and hides the reset control at the original amount', async () => {
    const user = userEvent.setup();
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe({ unitSystem: 'IMPERIAL' }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Weeknight chili' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Reset to 4 servings' }),
    ).toBeNull();
    expect(
      screen.queryByText('Amounts are scaled from 4 servings.'),
    ).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    expect(await screen.findByText('1.25 cups')).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Reset to 4 servings' }),
    );
    expect(await screen.findByText('1 cup')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Reset to 4 servings' }),
    ).toBeNull();
    expect(screen.getByText('Showing amounts for 4 servings.')).toBeTruthy();
  });

  it('shows a servings validation error below the compact stepper', async () => {
    const user = userEvent.setup();
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    const input = await screen.findByRole('textbox', { name: 'Servings' });
    await user.clear(input);
    await user.type(input, '0');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByRole('button', { name: 'Reset to 4 servings' }),
    ).toBeTruthy();
  });

  it('hides last cooked when the recipe has never been cooked', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Weeknight chili' }),
    ).toBeTruthy();
    expect(screen.queryByText(/Last cooked/)).toBeNull();
    expect(screen.getByText('Prep')).toBeTruthy();
    expect(screen.getByText('Cook')).toBeTruthy();
    expect(
      screen.getByRole('list', { name: 'Times and servings' }).textContent,
    ).toContain('Total');
  });

  it('shows last cooked with a calendar icon, separate from prep and cook times', async () => {
    const lastCookedAt = '2026-12-20T18:30:00.000Z';
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe({ lastCookedAt }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Weeknight chili' }),
    ).toBeTruthy();
    const cookedLabel = screen.getByText('Last cooked');
    const cooked = cookedLabel.parentElement;
    expect(cooked?.textContent).toContain(formatLastCooked(lastCookedAt));
    const time = cooked?.querySelector('time');
    expect(time?.getAttribute('dateTime')).toBe(lastCookedAt);
    expect(
      cooked?.parentElement?.querySelector('[aria-hidden="true"]'),
    ).toBeTruthy();
    const timeline = screen.getByRole('list', { name: 'Times and servings' });
    expect(timeline.textContent).not.toContain('Last cooked');
    expect(
      cookedLabel.compareDocumentPosition(screen.getByText('Prep')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      cooked?.parentElement?.querySelector('[data-timeline-connector]'),
    ).toBeNull();
    expect(screen.getAllByText('Last cooked')).toHaveLength(1);
  });

  it('shows pretty fractions in view and scales 1/3 exactly', async () => {
    const user = userEvent.setup();
    const loaded = recipe({
      servings: '1',
      unitSystem: 'IMPERIAL',
      ingredients: [
        {
          id: 'wine',
          position: 0,
          quantity: '0.333333',
          quantityDisplay: '1/3',
          quantityFormat: 'fraction',
          quantityNumerator: '1',
          quantityDenominator: '3',
          unit: 'cup',
          foodId: null,
          name: 'wine',
          note: null,
        },
        {
          id: 'salt',
          position: 1,
          quantity: '0.5',
          quantityDisplay: '0.5',
          quantityFormat: 'decimal',
          quantityNumerator: '1',
          quantityDenominator: '2',
          unit: 'tsp',
          foodId: null,
          name: 'salt',
          note: null,
        },
      ],
    });
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => loaded,
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(await screen.findByText('⅓ cup')).toBeTruthy();
    expect(screen.getByText('0.5 teaspoon')).toBeTruthy();
    expect(screen.queryByText('½ teaspoon')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    expect(await screen.findByText('1 cup')).toBeTruthy();
    expect(screen.getByText('1.5 teaspoons')).toBeTruthy();
  });

  it('converts quantities with the unit system toggle and keeps units that cannot convert', async () => {
    const user = userEvent.setup();
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    const metricCup = kitchenQuantity(1, 'cup', 'METRIC');
    expect(await screen.findByText(metricCup)).toBeTruthy();
    expect(screen.getByText('2 cloves')).toBeTruthy();
    expect(screen.getByText('1 bunch')).toBeTruthy();
    expect(screen.getByText('Shown as entered.')).toBeTruthy();

    await user.click(screen.getByLabelText('Unit system'));
    await user.click(screen.getByRole('option', { name: 'Imperial' }));

    expect(
      screen.getByText(kitchenQuantity(1, 'cup', 'IMPERIAL')),
    ).toBeTruthy();
    expect(screen.queryByText(metricCup)).toBeNull();
    expect(screen.getByText('2 cloves')).toBeTruthy();
    expect(screen.getByText('1 bunch')).toBeTruthy();
    expect(screen.getByText('Shown as entered.')).toBeTruthy();
  });

  it('shows group headings and leaves ungrouped recipes unchanged', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            ingredientHeadings: [
              {
                id: 'head-1',
                position: 0,
                beforeIndex: 0,
                name: 'Sauce',
              },
              {
                id: 'head-2',
                position: 1,
                beforeIndex: 2,
                name: 'Finish',
              },
            ],
            stepHeadings: [
              {
                id: 'step-head-1',
                position: 0,
                beforeIndex: 1,
                name: 'Simmer',
              },
            ],
          }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(await screen.findByRole('heading', { name: 'Sauce' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Finish' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Simmer' })).toBeTruthy();
    expect(screen.getByText('flour')).toBeTruthy();
    expect(screen.getByText('parsley')).toBeTruthy();
    expect(screen.getByText('Chop the garlic.')).toBeTruthy();
    expect(screen.getByText('Simmer the chili.')).toBeTruthy();
    expectIngredientListsHaveBullets();
    expectHeadingHasNoBullet('Sauce');
    expectHeadingHasNoBullet('Finish');
  });

  it('shows ingredients as a bulleted list that matches the step list layout', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            ingredients: [
              {
                id: 'flour',
                position: 0,
                quantity: '1',
                quantityDisplay: '1',
                quantityFormat: 'decimal',
                quantityNumerator: '1',
                quantityDenominator: '1',
                unit: 'cup',
                foodId: 'food-flour',
                name: 'flour',
                note: 'sifted, plus extra for dusting the work surface',
              },
              {
                id: 'garlic',
                position: 1,
                quantity: '2',
                quantityDisplay: '2',
                quantityFormat: 'decimal',
                quantityNumerator: '2',
                quantityDenominator: '1',
                unit: 'clove',
                foodId: null,
                name: 'garlic',
                note: null,
              },
            ],
          }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Weeknight chili' }),
    ).toBeTruthy();

    const ingredientSection = screen.getByRole('region', {
      name: 'Ingredients',
    });
    const preparationSection = screen.getByRole('region', {
      name: 'Preparation',
    });
    const ingredientList = ingredientSection.querySelector('ul');
    const stepList = preparationSection.querySelector('ol');
    expect(ingredientList).toBeTruthy();
    expect(stepList).toBeTruthy();
    expect(ingredientList?.className).toContain('flex');
    expect(ingredientList?.className).toContain('flex-col');
    expect(ingredientList?.className).toContain('gap-3');
    expect(ingredientList?.className).toContain('pl-5');
    expect(stepList?.className).toContain('gap-3');
    expect(stepList?.className).toContain('pl-5');

    const flourItem = screen.getByText('flour').closest('li');
    expect(flourItem).toBeTruthy();
    expect(flourItem?.className).toContain('leading-7');
    expect(flourItem?.textContent).toContain(
      'sifted, plus extra for dusting the work surface',
    );
    expect(flourItem?.querySelector('.font-medium')?.textContent).toBeTruthy();
    expectIngredientBullet(flourItem);

    const garlicItem = screen.getByText('garlic').closest('li');
    expect(garlicItem?.className).toContain('leading-7');
    expectIngredientBullet(garlicItem);

    const stepItem = screen.getByText('Chop the garlic.').closest('li');
    expect(stepItem?.className).toContain('leading-7');
    expect(ingredientSection.querySelectorAll('ul > li')).toHaveLength(2);
  });

  it('shows one quiet partial nutrition note for an ingredient gap', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        getModuleUnitSystem: async () => metricSettings(),
        getRecipeNutrition: async () =>
          nutrition({
            status: 'partial',
            perRecipe: [
              {
                code: 'VITC',
                name: 'Vitamin C',
                unit: 'mg',
                amount: 0,
                status: 'partial',
                excludedIngredientIds: ['honey'],
                displayTier: 'vitamin_mineral',
                parentCode: null,
                displayOrder: 220,
              },
            ],
            perServing: [
              {
                code: 'VITC',
                name: 'Vitamin C',
                unit: 'mg',
                amount: 0,
                status: 'partial',
                excludedIngredientIds: ['honey'],
                displayTier: 'vitamin_mineral',
                parentCode: null,
                displayOrder: 220,
              },
            ],
            ingredients: [
              {
                ingredientId: 'honey',
                name: 'Honey',
                quantity: '1',
                unit: 'tbsp',
                foodId: null,
                grams: null,
                status: 'uncalculated',
                issues: [],
              },
            ],
            issues: [
              {
                code: 'MISSING_FOOD',
                message:
                  'Ingredient "Honey" has no Food link, so it was not calculated.',
                ingredientId: 'honey',
                ingredientName: 'Honey',
                foodId: null,
                nutrientCode: null,
              },
            ],
          }),
      }),
    );

    const note = await screen.findByRole('note', { name: 'Partial nutrition' });
    expect(note.textContent).toBe(
      'Honey could not be converted to grams or lacked nutrition data, so these totals are incomplete.',
    );
    expect(note.querySelector('ul')).toBeNull();
    expect(
      screen.queryByText(
        'Partial. Some ingredients were left out of this nutrient.',
      ),
    ).toBeNull();
    expect(screen.queryByText(/Honey \(VITC\)/)).toBeNull();
  });

  it('says the module is turned off and does not load the recipe', async () => {
    const getRecipe = vi.fn();
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({ getRecipe }),
      { ...recipesModule, enabled: false },
    );

    expect(await screen.findByText('Recipes is turned off')).toBeTruthy();
    expect(getRecipe).not.toHaveBeenCalled();
  });

  it('shows scaled sub-recipe ingredients and steps under a heading', async () => {
    const user = userEvent.setup();
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            title: 'Pot pie',
            servings: '4',
            unitSystem: 'IMPERIAL',
            prepMinutes: 15,
            cookMinutes: 40,
            ingredients: [
              {
                id: 'crust-line',
                position: 0,
                quantity: '0.5',
                quantityDisplay: '1/2',
                quantityFormat: 'fraction',
                quantityNumerator: '1',
                quantityDenominator: '2',
                unit: 'batch',
                foodId: null,
                subRecipeId: CRUST_ID,
                subRecipe: {
                  id: CRUST_ID,
                  title: 'Pie crust',
                  servings: '2',
                  prepMinutes: 20,
                  cookMinutes: 25,
                  extraTimes: [
                    {
                      id: 'chill',
                      position: 0,
                      name: 'Chill',
                      minutes: 30,
                    },
                  ],
                  scale: '0.5',
                  ingredients: [
                    {
                      id: 'butter',
                      position: 0,
                      quantity: '0.25',
                      quantityDisplay: '1/4',
                      quantityFormat: 'fraction',
                      quantityNumerator: '1',
                      quantityDenominator: '4',
                      unit: 'cup',
                      foodId: null,
                      name: 'butter',
                      note: null,
                    },
                  ],
                  steps: [
                    {
                      id: 'crust-step',
                      position: 0,
                      text: 'Cut in the butter.',
                    },
                  ],
                  ingredientHeadings: [
                    {
                      id: 'dough',
                      position: 0,
                      beforeIndex: 0,
                      name: 'Dough',
                    },
                  ],
                  stepHeadings: [],
                },
                name: 'Pie crust',
                note: null,
              },
            ],
            steps: [{ id: 'step-1', position: 0, text: 'Fill and bake.' }],
          }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Pot pie' }),
    ).toBeTruthy();
    expect(screen.getByText('½ batch')).toBeTruthy();
    const headings = screen.getAllByRole('heading', { name: 'Pie crust' });
    expect(headings).toHaveLength(2);
    expect(headings[0]?.querySelector('a')?.getAttribute('href')).toBe(
      `/recipes/${CRUST_ID}`,
    );
    expect(screen.getByRole('heading', { name: 'Dough' })).toBeTruthy();
    expect(screen.getByText('¼ cup')).toBeTruthy();
    expect(screen.getByText('Cut in the butter.')).toBeTruthy();
    expectIngredientListsHaveBullets();
    expectHeadingHasNoBullet('Dough');
    for (const heading of headings) {
      expect(heading.querySelector('[aria-hidden="true"]')).toBeNull();
      expect(heading.tagName === 'H3' || heading.tagName === 'H4').toBe(true);
    }
    expect(screen.getByText('Fill and bake.')).toBeTruthy();
    const times = screen.getByText('Prep 20 min').parentElement;
    expect(times?.className).toContain('flex');
    expect(times?.textContent).toContain('Cook 25 min');
    expect(times?.textContent).toContain('Chill 30 min');
    expect(times?.textContent).toContain('Total 1 hr 15 min');
    expect(screen.getAllByText('Total 1 hr 15 min').length).toBeGreaterThan(0);
    const ingredientSection = screen.getByRole('region', {
      name: 'Ingredients',
    });
    expect(ingredientSection.textContent).not.toContain('Prep 20 min');
    expect(screen.getByText('15 min')).toBeTruthy();
    expect(screen.getByText('40 min')).toBeTruthy();
    expect(screen.getByText('55 min')).toBeTruthy();
    expect(screen.queryByText('1 hr 20 min')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    await user.click(screen.getByRole('button', { name: 'Increase servings' }));
    expect(await screen.findByText('1 batch')).toBeTruthy();
    expect(screen.getByText('½ cup')).toBeTruthy();
  });

  it('shows an unavailable sub-recipe without breaking the page', async () => {
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            ingredients: [
              {
                id: 'secret-line',
                position: 0,
                quantity: '1',
                quantityDisplay: '1',
                quantityFormat: 'decimal',
                quantityNumerator: '1',
                quantityDenominator: '1',
                unit: 'batch',
                foodId: null,
                subRecipeId: CRUST_ID,
                subRecipe: null,
                name: 'Secret sauce',
                note: null,
              },
            ],
          }),
        getRecipeNutrition: async () =>
          nutrition({
            status: 'partial',
          }),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Weeknight chili' }),
    ).toBeTruthy();
    expect(screen.getByText('1 batch')).toBeTruthy();
    expect(screen.getAllByText('Secret sauce').length).toBeGreaterThan(0);
    expect(screen.getAllByText('This sub-recipe is unavailable.').length).toBe(
      2,
    );
    expect(screen.queryByRole('link', { name: 'Secret sauce' })).toBeNull();
    expect(
      screen.getByRole('region', { name: 'Nutrition Facts' }),
    ).toBeTruthy();
  });

  it('shows the API error when a recipe used as a sub-recipe cannot be deleted', async () => {
    const user = userEvent.setup();
    const deleteRecipe = vi.fn(async () => {
      throw new ApiClientError(
        'DELETE /recipes/:id failed (400): This recipe is used as a sub-recipe and cannot be deleted until those links are removed.',
        { status: 400, url: `http://127.0.0.1:3001/recipes/${RECIPE_ID}` },
      );
    });
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
        deleteRecipe,
      }),
    );

    await screen.findByRole('heading', { name: 'Weeknight chili' });
    await user.click(screen.getByRole('button', { name: 'Recipe actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete recipe' }));
    await user.click(
      await screen.findByRole('button', { name: 'Delete recipe' }),
    );
    expect(
      await screen.findByText(
        'This recipe is used as a sub-recipe and cannot be deleted until those links are removed.',
      ),
    ).toBeTruthy();
    expect(navigation.push).not.toHaveBeenCalledWith('/recipes');
  });

  it('asks before deleting a recipe', async () => {
    const user = userEvent.setup();
    const deleteRecipe = vi.fn(async () => undefined);
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
        deleteRecipe,
      }),
    );

    expect(await screen.findByRole('link', { name: 'Edit' })).toHaveProperty(
      'href',
      expect.stringContaining(`/recipes/${RECIPE_ID}/edit`),
    );
    await user.click(screen.getByRole('button', { name: 'Recipe actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete recipe' }));
    expect(deleteRecipe).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete this recipe?',
    });
    expect(dialog.textContent).toContain('Weeknight chili');
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Cancel', 'Delete recipe']);
    expect(within(dialog).queryByText('Nothing to show.')).toBeNull();
    await user.keyboard('{Escape}');
    expect(deleteRecipe).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Recipe actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete recipe' }));
    await user.click(
      await screen.findByRole('button', { name: 'Delete recipe' }),
    );
    await waitFor(() => {
      expect(deleteRecipe).toHaveBeenCalledWith(RECIPE_ID);
    });
    expect(navigation.push).toHaveBeenCalledWith('/recipes');
  });

  it('pins back, title, Edit, and the delete menu on the preview bar', async () => {
    const user = userEvent.setup();
    const longTitle =
      'Slow-simmered weeknight chili with roasted peppers, black beans, and a very long household name';
    renderWithModules(
      <RecipeDetailScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe({ title: longTitle }),
        getRecipeNutrition: async () => nutrition(),
        getModuleUnitSystem: async () => metricSettings(),
      }),
    );

    const heading = await screen.findByRole('heading', { name: longTitle });
    const back = screen.getByRole('link', { name: 'All recipes' });
    const edit = screen.getByRole('link', { name: 'Edit' });
    const menu = screen.getByRole('button', { name: 'Recipe actions' });
    const bar = document.querySelector('[data-pinned-page-bar]');

    expect(back.getAttribute('href')).toBe('/recipes');
    expect(edit.getAttribute('href')).toContain(`/recipes/${RECIPE_ID}/edit`);
    expect(edit.textContent).toContain('Edit');
    expect(follows(back, heading)).toBe(true);
    expect(follows(heading, edit)).toBe(true);
    expect(follows(edit, menu)).toBe(true);
    expect(heading.className).toContain('truncate');
    expect(heading.className).toContain('text-lg');
    expect(bar?.className).toContain('sticky');
    expect(bar?.className).toContain('top-0');
    expect(bar?.className).toContain('bg-background');
    expect(bar?.className).toContain('border-b');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'All recipes' })).toBe(back);

    await user.click(menu);
    expect(
      screen.getByRole('menuitem', { name: 'Delete recipe' }),
    ).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
  });
});
