import { render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { ApiClientError } from '@vita/core';
import type {
  ApiClient,
  FoodRecord,
  ModuleSummary,
  RecipeResponse,
  RecipeWriteInput,
} from '@vita/core';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ModulesContext } from '../../components/modules-context';
import { UnsavedWorkProvider } from '../../components/unsaved-work';
import { stubApiClient } from '../../test/stub-api-client';
import { RecipeCreateScreen, RecipeEditScreen } from './recipe-editor';

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/recipes/new',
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
const FOOD_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CRUST_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const recipesModule: ModuleSummary = {
  id: 'recipes',
  name: 'Recipes',
  description: 'Create, edit, and search recipes.',
  version: '0.1.0',
  permissions: ['recipes:read', 'recipes:write'],
  enabled: true,
  icon: 'book-open',
  categories: ['kitchen'],
};

function food(name: string): FoodRecord {
  return {
    id: FOOD_ID,
    householdId: 'home',
    name,
    description: null,
    source: 'USER',
    sourceId: 'flour',
    category: null,
    brand: null,
    createdById: null,
    nutrients: [],
    portions: [],
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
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
        id: 'beans',
        position: 0,
        quantity: '1',
        quantityDisplay: '1',
        quantityFormat: 'decimal',
        quantityNumerator: '1',
        quantityDenominator: '1',
        unit: 'cup',
        foodId: FOOD_ID,
        name: 'beans',
        note: null,
      },
    ],
    steps: [{ id: 'step-1', position: 0, text: 'Simmer.' }],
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

function renderEditor(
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

async function chooseUnit(
  user: ReturnType<typeof userEvent.setup>,
  label: RegExp,
  option: string,
): Promise<void> {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(screen.getByRole('option', { name: option }));
}

describe('recipe form', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    navigation.push.mockReset();
  });

  it('lays out ingredient cards with the name first and compact labels', async () => {
    const user = userEvent.setup();
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    const card = await screen.findByRole('listitem', { name: 'Ingredient 1' });
    const name = within(card).getByRole('combobox', { name: 'Ingredient 1' });
    const quantity = within(card).getByRole('textbox', {
      name: 'Quantity for ingredient 1',
    });
    const unit = within(card).getByRole('button', {
      name: 'Unit for ingredient 1',
    });
    const note = within(card).getByRole('textbox', {
      name: 'Note for ingredient 1',
    });

    expect(follows(name, quantity)).toBe(true);
    expect(follows(quantity, unit)).toBe(true);
    expect(follows(unit, note)).toBe(true);
    expect(quantity.closest('.grid-cols-2')).toBe(unit.closest('.grid-cols-2'));
    expect(quantity.getAttribute('placeholder')).toBe('1 1/2');
    expect(screen.queryByText('1 1/2, 3/4, 0.5, or 2.')).toBeNull();
    expect(note.tagName).toBe('TEXTAREA');
    expect(note.getAttribute('rows')).toBe('2');
    expect(visibleLabelText(name)).toBe('Ingredient');
    expect(visibleLabelText(quantity)).toBe('Quantity');
    expect(visibleLabelText(unit)).toBe('Unit');
    expect(visibleLabelText(note)).toBe('Note');
    expect(quantity.hasAttribute('required')).toBe(false);
    expect(visibleLabelText(note)).not.toContain('(optional)');
    expect(visibleLabelText(quantity)).not.toContain('(optional)');

    await user.type(quantity, '1');
    const started = screen.getByRole('listitem', { name: 'Ingredient 1' });
    const startedNote = within(started).getByRole('textbox', {
      name: 'Note for ingredient 1 (optional)',
    });
    expect(visibleLabelText(startedNote)).toBe('Note (optional)');
    expect(
      visibleLabelText(
        within(started).getByRole('textbox', {
          name: 'Quantity for ingredient 1',
        }),
      ),
    ).toBe('Quantity');
    expect(
      within(started)
        .getByRole('textbox', { name: 'Quantity for ingredient 1' })
        .getAttribute('aria-required'),
    ).toBe('true');

    const trailing = screen.getByRole('listitem', { name: 'Ingredient 2' });
    const trailingNote = within(trailing).getByRole('textbox', {
      name: 'Note for ingredient 2',
    });
    expect(visibleLabelText(trailingNote)).toBe('Note');
    expect(
      within(trailing)
        .getByRole('textbox', { name: 'Quantity for ingredient 2' })
        .hasAttribute('required'),
    ).toBe(false);
    expect(
      document.getElementById('recipe-title-label')?.textContent,
    ).toContain('*');
  });

  it('creates a recipe with a fraction, a catalog food, and free text', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async (input: RecipeWriteInput) =>
      recipe({
        title: input.title,
        servings: input.servings,
        ingredients: [],
        steps: [],
        photo: null,
      }),
    );
    const searchFoods = vi.fn(
      async (input: Parameters<ApiClient['searchFoods']>[0]) => ({
        query: input.q,
        source: null,
        limit: input.limit ?? 8,
        offset: 0,
        total: input.q.toLowerCase().includes('flour') ? 1 : 0,
        foods: input.q.toLowerCase().includes('flour')
          ? [food('All-purpose flour')]
          : [],
      }),
    );
    renderEditor(
      <RecipeCreateScreen />,
      stubApiClient({ createRecipe, searchFoods }),
    );

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Chili',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '4');
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
      '1 1/2',
    );
    await chooseUnit(user, /Unit for ingredient 1/, 'cup');
    const ingredient = screen.getByRole('combobox', { name: /Ingredient 1/ });
    await user.type(ingredient, 'flour');
    await user.click(
      await screen.findByRole('option', { name: 'All-purpose flour' }),
    );
    expect(screen.getByText('Linked to the food catalog.')).toBeTruthy();
    expect(screen.queryByText(/FoodData Central/)).toBeNull();
    expect(screen.queryByText(/Canadian Nutrient File/)).toBeNull();
    expect(screen.queryByText(/Open Food Facts/)).toBeNull();
    expect(screen.queryByText(/Open Database License/)).toBeNull();

    expect(screen.queryByRole('button', { name: 'Add ingredient' })).toBeNull();
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 2/ }),
      '1',
    );
    await chooseUnit(user, /Unit for ingredient 2/, 'teaspoon (tsp)');
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 2/ }),
      "Grandma's honey",
    );
    expect(
      await screen.findByText(
        'No matching foods or recipes. This line will be saved as free text.',
      ),
    ).toBeTruthy();
    await user.type(screen.getByRole('textbox', { name: /Step 1/ }), 'Simmer.');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalledTimes(1);
    });
    const body = createRecipe.mock.calls[0]?.[0];
    expect(body).toMatchObject({
      title: 'Chili',
      servings: '4',
      unitSystem: null,
      ingredients: [
        {
          quantity: '1 1/2',
          unit: 'cup',
          foodId: FOOD_ID,
          name: 'All-purpose flour',
          note: null,
        },
        {
          quantity: '1',
          unit: 'tsp',
          foodId: null,
          name: "Grandma's honey",
          note: null,
        },
      ],
      steps: [{ text: 'Simmer.' }],
    });
    expect(navigation.push).toHaveBeenCalledWith(`/recipes/${RECIPE_ID}`);
    expect(sessionStorage.getItem('vita.draft.recipes.new')).toBeNull();
  });

  it('reorders ingredients and steps from the keyboard', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async (input: RecipeWriteInput) =>
      recipe({ photo: null, title: input.title }),
    );
    renderEditor(
      <RecipeCreateScreen />,
      stubApiClient({
        createRecipe,
        searchFoods: async (
          input: Parameters<ApiClient['searchFoods']>[0],
        ) => ({
          query: input.q,
          source: null,
          limit: 8,
          offset: 0,
          total: 0,
          foods: [],
        }),
      }),
    );

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Soup',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '2');
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
      '1',
    );
    await chooseUnit(user, /Unit for ingredient 1/, 'cup');
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 1/ }),
      'Flour',
    );
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 2/ }),
      '2',
    );
    await chooseUnit(user, /Unit for ingredient 2/, 'teaspoon (tsp)');
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 2/ }),
      'Salt',
    );
    await user.type(screen.getByRole('textbox', { name: /Step 1/ }), 'Chop');
    expect(screen.queryByRole('button', { name: 'Add step' })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: /Step 2/ }), 'Simmer');

    const moveIngredient = screen.getByRole('button', {
      name: 'Move ingredient 1 down',
    });
    moveIngredient.focus();
    await user.keyboard('{Enter}');
    expect(
      (
        screen.getByRole('combobox', {
          name: /Ingredient 1/,
        }) as HTMLInputElement
      ).value,
    ).toBe('Salt');

    const moveStep = screen.getByRole('button', { name: 'Move step 1 down' });
    moveStep.focus();
    await user.keyboard('{Enter}');
    expect(
      (screen.getByRole('textbox', { name: /Step 1/ }) as HTMLInputElement)
        .value,
    ).toBe('Simmer');

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalled();
    });
    const body = createRecipe.mock.calls[0]?.[0];
    expect(body?.ingredients.map((item) => item.name)).toEqual([
      'Salt',
      'Flour',
    ]);
    expect(body?.steps.map((item) => item.text)).toEqual(['Simmer', 'Chop']);
  });

  it('shows field and form errors and does not save', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn();
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    expect(
      await screen.findByText((_, element) => {
        return element?.tagName === 'P' && element.textContent === '* Required';
      }),
    ).toBeTruthy();
    expect(screen.queryByText('(required)')).toBeNull();
    expect(
      screen
        .getByRole('textbox', { name: 'Title' })
        .getAttribute('aria-required'),
    ).toBe('true');
    expect(
      screen
        .getByRole('textbox', { name: /Quantity for ingredient 1/ })
        .hasAttribute('required'),
    ).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Title is required.')).toBeTruthy();
    expect(screen.getByText('Servings is required.')).toBeTruthy();
    expect(screen.getByText('Fix the fields marked below.')).toBeTruthy();
    expect(createRecipe).not.toHaveBeenCalled();

    await user.type(screen.getByRole('textbox', { name: /Title/ }), 'Chili');
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '4');
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
      'abc',
    );
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 1/ }),
      'Salt',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      screen.getByText(
        'Quantity must be a number, decimal, or fraction such as 1 1/2.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Choose a unit.')).toBeTruthy();
    expect(createRecipe).not.toHaveBeenCalled();

    await user.clear(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
    );
    await user.clear(screen.getByRole('combobox', { name: /Ingredient 1/ }));
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
      '2',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Name is required.')).toBeTruthy();
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it('edits a recipe', async () => {
    const user = userEvent.setup();
    const updateRecipe = vi.fn(async () => recipe({ title: 'Sunday chili' }));
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        updateRecipe,
      }),
    );

    const title = await screen.findByRole('textbox', { name: /Title/ });
    expect((title as HTMLInputElement).value).toBe('Weeknight chili');
    await user.clear(title);
    await user.type(title, 'Sunday chili');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateRecipe).toHaveBeenCalledWith(
        RECIPE_ID,
        expect.objectContaining({ title: 'Sunday chili', servings: '4' }),
      );
    });
    expect(navigation.push).toHaveBeenCalledWith(`/recipes/${RECIPE_ID}`);
  });

  it('appends a blank ingredient and step as soon as the trailing row is edited', async () => {
    const user = userEvent.setup();
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    const quantity = await screen.findByRole('textbox', {
      name: /Quantity for ingredient 1/,
    });
    expect(
      screen.queryByRole('textbox', { name: /Quantity for ingredient 2/ }),
    ).toBeNull();
    await user.type(quantity, '1');
    expect(document.activeElement).toBe(quantity);
    expect((quantity as HTMLInputElement).value).toBe('1');
    expect(
      screen.getByRole('textbox', { name: /Quantity for ingredient 2/ }),
    ).toBeTruthy();

    const step = screen.getByRole('textbox', { name: /Step 1/ });
    await user.type(step, 'Chop');
    expect(document.activeElement).toBe(step);
    expect((step as HTMLInputElement).value).toBe('Chop');
    expect(screen.getByRole('textbox', { name: /Step 2/ })).toBeTruthy();
  });

  it('saves a recipe without validating untouched trailing blank rows', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async (input: RecipeWriteInput) =>
      recipe({ title: input.title, photo: null, ingredients: [], steps: [] }),
    );
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Toast',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '1');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalledTimes(1);
    });
    expect(createRecipe.mock.calls[0]?.[0]).toMatchObject({
      title: 'Toast',
      servings: '1',
      ingredients: [],
      steps: [],
      extraTimes: [],
    });
  });

  it('appends a blank extra time as soon as the trailing row is edited', async () => {
    const user = userEvent.setup();
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    const name = await screen.findByRole('combobox', {
      name: /Name for extra time 1/,
    });
    expect(
      screen.queryByRole('combobox', { name: /Name for extra time 2/ }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /Add time/i })).toBeNull();
    expect(name.getAttribute('list')).toBe('recipe-extra-time-names');
    expect(
      document.querySelector(
        '#recipe-extra-time-names option[value="Marinate"]',
      ),
    ).toBeTruthy();
    await user.type(name, 'Marinate');
    expect(document.activeElement).toBe(name);
    expect((name as HTMLInputElement).value).toBe('Marinate');
    expect(
      screen.getByRole('combobox', { name: /Name for extra time 2/ }),
    ).toBeTruthy();
  });

  it('shows a validation error for a partial extra time and saves a filled one', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async (input: RecipeWriteInput) =>
      recipe({
        title: input.title,
        photo: null,
        extraTimes: (input.extraTimes ?? []).map((extraTime, position) => ({
          id: `time-${position}`,
          position,
          name: extraTime.name,
          minutes: extraTime.minutes,
        })),
      }),
    );
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Dough',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '1');
    await user.type(
      screen.getByRole('combobox', { name: /Name for extra time 1/ }),
      'Rise',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Duration is required.')).toBeTruthy();
    expect(createRecipe).not.toHaveBeenCalled();

    await user.type(
      screen.getByRole('textbox', { name: /Minutes for extra time 1/ }),
      '45',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalledTimes(1);
    });
    expect(createRecipe.mock.calls[0]?.[0]).toMatchObject({
      extraTimes: [{ name: 'Rise', minutes: 45 }],
    });
  });

  it('keeps a trailing blank extra time after removing a filled row', async () => {
    const user = userEvent.setup();
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    await user.type(
      await screen.findByRole('combobox', { name: /Name for extra time 1/ }),
      'Rest',
    );
    await user.type(
      screen.getByRole('textbox', { name: /Minutes for extra time 1/ }),
      '10',
    );
    await user.click(
      screen.getByRole('button', { name: 'Remove extra time 1' }),
    );
    expect(
      (
        screen.getByRole('combobox', {
          name: /Name for extra time 1/,
        }) as HTMLInputElement
      ).value,
    ).toBe('');
    expect(
      screen.queryByRole('combobox', { name: /Name for extra time 2/ }),
    ).toBeNull();
    expect(
      (
        screen.getByRole('button', {
          name: 'Remove extra time 1',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('keeps a trailing blank row after removing a filled ingredient', async () => {
    const user = userEvent.setup();
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    await user.type(
      await screen.findByRole('textbox', { name: /Quantity for ingredient 1/ }),
      '1',
    );
    await user.click(
      screen.getByRole('button', { name: 'Remove ingredient 1' }),
    );
    expect(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole('textbox', {
          name: /Quantity for ingredient 1/,
        }) as HTMLInputElement
      ).value,
    ).toBe('');
    expect(
      screen.queryByRole('textbox', { name: /Quantity for ingredient 2/ }),
    ).toBeNull();
    expect(
      (
        screen.getByRole('button', {
          name: 'Remove ingredient 1',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('shows trailing blank rows when editing a saved recipe', async () => {
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
      }),
    );

    expect(
      (
        (await screen.findByRole('combobox', {
          name: /Ingredient 1/,
        })) as HTMLInputElement
      ).value,
    ).toBe('beans');
    expect(
      (
        screen.getByRole('textbox', {
          name: /Quantity for ingredient 2/,
        }) as HTMLInputElement
      ).value,
    ).toBe('');
    expect(
      (screen.getByRole('textbox', { name: /Step 1/ }) as HTMLInputElement)
        .value,
    ).toBe('Simmer.');
    expect(
      (screen.getByRole('textbox', { name: /Step 2/ }) as HTMLInputElement)
        .value,
    ).toBe('');
    expect(screen.queryByRole('button', { name: 'Add ingredient' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add step' })).toBeNull();
  });

  it('uploads a replacement photo', async () => {
    const user = userEvent.setup();
    const attachRecipePhoto = vi.fn(async (id: string, file: Blob) => {
      expect(id).toBe(RECIPE_ID);
      expect(file).toBeInstanceOf(Blob);
      return recipe();
    });
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        updateRecipe: async () => recipe(),
        attachRecipePhoto,
        removeRecipePhoto: async () => recipe({ photo: null }),
      }),
    );

    const file = new File([Uint8Array.from([1, 2, 3])], 'chili.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(await screen.findByLabelText('Replace photo'), file);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(attachRecipePhoto).toHaveBeenCalledTimes(1);
    });
    const uploaded = attachRecipePhoto.mock.calls[0]?.[1];
    expect(uploaded).toBeInstanceOf(File);
    if (!(uploaded instanceof File)) {
      throw new Error('Expected the photo upload to be a file.');
    }
    expect(uploaded.name).toBe('chili.jpg');
    expect(uploaded.type).toBe('image/jpeg');
  });

  it('removes the current photo only after save', async () => {
    const user = userEvent.setup();
    const removeRecipePhoto = vi.fn(async () => recipe({ photo: null }));
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        updateRecipe: async () => recipe(),
        removeRecipePhoto,
      }),
    );

    await screen.findByRole('textbox', { name: /Title/ });
    expect(removeRecipePhoto).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(
      screen.getByText('Photo will be removed when you save.'),
    ).toBeTruthy();
    expect(removeRecipePhoto).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(removeRecipePhoto).toHaveBeenCalledWith(RECIPE_ID);
    });
  });

  it('keeps the draft in sessionStorage only', async () => {
    const user = userEvent.setup();
    const persistent = Reflect.get(globalThis, 'local' + 'Storage') as Storage;
    const persistentSet = vi.spyOn(persistent, 'setItem');
    const createRecipe = vi.fn(async () =>
      recipe({ title: 'Soup', photo: null }),
    );
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Soup',
    );
    await waitFor(() => {
      expect(sessionStorage.getItem('vita.draft.recipes.new')).toContain(
        'Soup',
      );
    });
    expect(persistentSet).not.toHaveBeenCalled();
    expect(persistent.length).toBe(0);

    await user.click(screen.getByRole('link', { name: 'All recipes' }));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => {
      expect(sessionStorage.getItem('vita.draft.recipes.new')).toBeNull();
    });
    expect(navigation.push).toHaveBeenCalledWith('/recipes');

    navigation.push.mockReset();
    await user.type(screen.getByRole('textbox', { name: /Title/ }), 'Soup');
    const servings = screen.getByRole('textbox', { name: /^Servings/ });
    await user.type(servings, '2');
    expect((servings as HTMLInputElement).value).toBe('2');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalled();
    });
    expect(sessionStorage.getItem('vita.draft.recipes.new')).toBeNull();
    persistentSet.mockRestore();
  });

  it('adds, names, moves, and deletes ingredient and step groups', async () => {
    const user = userEvent.setup({ delay: null });
    const createRecipe = vi.fn(async (input: RecipeWriteInput) =>
      recipe({ title: input.title, photo: null }),
    );
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Meatloaf',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '4');
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
      '1',
    );
    await chooseUnit(user, /Unit for ingredient 1/, 'pound (lb)');
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 1/ }),
      'beef',
    );
    await user.click(
      screen.getByRole('button', { name: 'Add ingredient group' }),
    );
    const groupName = await screen.findByRole('textbox', {
      name: /Ingredient group 1 name/,
    });
    expect(document.activeElement).toBe(groupName);
    await user.type(groupName, 'Glaze');
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 2/ }),
      '1/4',
    );
    await chooseUnit(user, /Unit for ingredient 2/, 'cup');
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 2/ }),
      'ketchup',
    );
    await user.click(screen.getByRole('button', { name: 'Add step group' }));
    await user.type(
      screen.getByRole('textbox', { name: /Step group 1 name/ }),
      'Finish',
    );
    await user.type(
      screen.getByRole('textbox', { name: /Step 1/ }),
      'Bake the loaf.',
    );

    await user.click(
      screen.getByRole('button', { name: 'Move ingredient group 1 up' }),
    );
    expect(
      screen.getByRole('textbox', { name: /Ingredient group 1 name/ }),
    ).toHaveProperty('value', 'Glaze');
    await user.click(
      screen.getByRole('button', { name: 'Remove ingredient group 1' }),
    );
    expect(
      screen.queryByRole('textbox', { name: /Ingredient group 1 name/ }),
    ).toBeNull();
    expect(
      (
        screen.getByRole('combobox', {
          name: /Ingredient 1/,
        }) as HTMLInputElement
      ).value,
    ).toBe('beef');
    expect(
      (
        screen.getByRole('combobox', {
          name: /Ingredient 2/,
        }) as HTMLInputElement
      ).value,
    ).toBe('ketchup');

    expect(
      screen.getByRole('textbox', { name: /Quantity for ingredient 3/ }),
    ).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Add ingredient group' }),
    );
    await user.type(
      screen.getByRole('textbox', { name: /Ingredient group 1 name/ }),
      'Glaze',
    );
    await user.click(
      screen.getByRole('button', { name: 'Move ingredient group 1 up' }),
    );

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalledTimes(1);
    });
    expect(createRecipe.mock.calls[0]?.[0]).toMatchObject({
      ingredients: [
        { name: 'beef', quantity: '1', unit: 'lb' },
        { name: 'ketchup', quantity: '1/4', unit: 'cup' },
      ],
      ingredientHeadings: [{ name: 'Glaze', beforeIndex: 1 }],
      steps: [{ text: 'Bake the loaf.' }],
      stepHeadings: [{ name: 'Finish', beforeIndex: 0 }],
    });
  });

  it('picks a saved recipe, saves the amount, and keeps a trailing blank row', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async (input: RecipeWriteInput) =>
      recipe({ title: input.title, photo: null }),
    );
    const searchFoods = vi.fn(
      async (input: Parameters<ApiClient['searchFoods']>[0]) => ({
        query: input.q,
        source: null,
        limit: input.limit ?? 8,
        offset: 0,
        total: 0,
        foods: [],
      }),
    );
    const searchRecipes = vi.fn(async (input: { q?: string } = {}) => ({
      recipes:
        input.q !== undefined && input.q.toLowerCase().includes('crust')
          ? [
              recipe({
                id: CRUST_ID,
                title: 'Pie crust',
                servings: '2',
                photo: null,
                ingredients: [],
                steps: [],
              }),
            ]
          : [],
    }));
    renderEditor(
      <RecipeCreateScreen />,
      stubApiClient({ createRecipe, searchFoods, searchRecipes }),
    );

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Pot pie',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '4');
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 1/ }),
      'crust',
    );
    await user.click(
      await screen.findByRole('option', { name: 'Recipe: Pie crust' }),
    );
    expect(screen.getByText('Linked to a saved recipe.')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'View Pie crust' }).getAttribute('href'),
    ).toBe(`/recipes/${CRUST_ID}`);
    expect(
      screen.queryByRole('textbox', { name: /Quantity for ingredient 2/ }),
    ).toBeTruthy();
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
      '1/2',
    );
    expect(
      screen.getByRole('button', { name: /Unit for ingredient 1/ }).textContent,
    ).toContain('batch');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalledTimes(1);
    });
    expect(createRecipe.mock.calls[0]?.[0]).toMatchObject({
      title: 'Pot pie',
      ingredients: [
        {
          quantity: '1/2',
          unit: 'batch',
          foodId: null,
          subRecipeId: CRUST_ID,
          name: 'Pie crust',
        },
      ],
    });
    expect(createRecipe.mock.calls[0]?.[0]?.ingredientHeadings ?? []).toEqual(
      [],
    );
  });

  it('edits a sub-recipe amount without copying nested rows into the parent', async () => {
    const user = userEvent.setup();
    const updateRecipe = vi.fn(async () => recipe({ title: 'Pot pie' }));
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            title: 'Pot pie',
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
                  steps: [{ id: 'crust-step', position: 0, text: 'Chill.' }],
                  ingredientHeadings: [],
                  stepHeadings: [],
                  extraTimes: [],
                },
                name: 'Pie crust',
                note: null,
              },
            ],
            steps: [{ id: 'step-1', position: 0, text: 'Bake.' }],
          }),
        updateRecipe,
      }),
    );

    expect(
      (
        (await screen.findByRole('combobox', {
          name: /Ingredient 1/,
        })) as HTMLInputElement
      ).value,
    ).toBe('Pie crust');
    expect(screen.queryByDisplayValue('butter')).toBeNull();
    expect(screen.queryByDisplayValue('Chill.')).toBeNull();
    const subRecipeCard = screen.getByRole('listitem', {
      name: 'Ingredient 1',
    });
    const subRecipeName = within(subRecipeCard).getByRole('combobox', {
      name: 'Ingredient 1',
    });
    const subRecipeQuantity = within(subRecipeCard).getByRole('textbox', {
      name: 'Quantity for ingredient 1',
    });
    const subRecipeUnit = within(subRecipeCard).getByRole('button', {
      name: 'Unit for ingredient 1',
    });
    expect(follows(subRecipeName, subRecipeQuantity)).toBe(true);
    expect(subRecipeQuantity.closest('.grid-cols-2')).toBe(
      subRecipeUnit.closest('.grid-cols-2'),
    );
    expect(visibleLabelText(subRecipeName)).toBe('Ingredient');
    const quantity = screen.getByRole('textbox', {
      name: /Quantity for ingredient 1/,
    });
    expect((quantity as HTMLInputElement).value).toBe('1/2');
    await user.clear(quantity);
    await user.type(quantity, '1');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateRecipe).toHaveBeenCalledTimes(1);
    });
    expect(updateRecipe).toHaveBeenCalledWith(
      RECIPE_ID,
      expect.objectContaining({
        ingredients: [
          expect.objectContaining({
            quantity: '1',
            unit: 'batch',
            subRecipeId: CRUST_ID,
            name: 'Pie crust',
          }),
        ],
      }),
    );
  });

  it('removes a sub-recipe ingredient from the editor', async () => {
    const user = userEvent.setup();
    const updateRecipe = vi.fn(async () => recipe({ title: 'Pot pie' }));
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () =>
          recipe({
            title: 'Pot pie',
            ingredients: [
              {
                id: 'crust-line',
                position: 0,
                quantity: '1',
                quantityDisplay: '1',
                quantityFormat: 'decimal',
                quantityNumerator: '1',
                quantityDenominator: '1',
                unit: 'batch',
                foodId: null,
                subRecipeId: CRUST_ID,
                name: 'Pie crust',
                note: null,
              },
            ],
          }),
        updateRecipe,
      }),
    );

    await screen.findByRole('combobox', { name: /Ingredient 1/ });
    await user.click(
      screen.getByRole('button', { name: 'Remove ingredient 1' }),
    );
    expect(
      (
        screen.getByRole('combobox', {
          name: /Ingredient 1/,
        }) as HTMLInputElement
      ).value,
    ).toBe('');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateRecipe).toHaveBeenCalledTimes(1);
    });
    expect(updateRecipe).toHaveBeenCalledWith(
      RECIPE_ID,
      expect.objectContaining({
        ingredients: [],
      }),
    );
  });

  it('shows a cycle error from the API', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async () => {
      throw new ApiClientError(
        'POST /recipes failed (400): A sub-recipe link cannot include this recipe, directly or through other sub-recipes.',
        { status: 400, url: 'http://127.0.0.1:3001/recipes' },
      );
    });
    renderEditor(
      <RecipeCreateScreen />,
      stubApiClient({
        createRecipe,
        searchFoods: async (input) => ({
          query: input.q,
          source: null,
          limit: 8,
          offset: 0,
          total: 0,
          foods: [],
        }),
        searchRecipes: async () => ({
          recipes: [
            recipe({
              id: CRUST_ID,
              title: 'Pie crust',
              photo: null,
              ingredients: [],
              steps: [],
            }),
          ],
        }),
      }),
    );

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Pot pie',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '4');
    await user.type(
      screen.getByRole('textbox', { name: /Quantity for ingredient 1/ }),
      '1',
    );
    await user.type(
      screen.getByRole('combobox', { name: /Ingredient 1/ }),
      'crust',
    );
    await user.click(
      await screen.findByRole('option', { name: 'Recipe: Pie crust' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(
        'A sub-recipe link cannot include this recipe, directly or through other sub-recipes.',
      ),
    ).toBeTruthy();
  });

  it('does not load a recipe when the module is turned off', async () => {
    const getRecipe = vi.fn();
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({ getRecipe }),
      { ...recipesModule, enabled: false },
    );
    expect(await screen.findByText('Recipes is turned off')).toBeTruthy();
    expect(getRecipe).not.toHaveBeenCalled();
  });

  it('puts back, title, Save, and no delete menu on a new recipe', async () => {
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    const heading = await screen.findByRole('heading', { name: 'New recipe' });
    const back = screen.getByRole('link', { name: 'All recipes' });
    const save = screen.getByRole('button', { name: 'Save' });
    expect(back.getAttribute('href')).toBe('/recipes');
    expect(follows(back, heading)).toBe(true);
    expect(follows(heading, save)).toBe(true);
    expect(save.getAttribute('type')).toBe('submit');
    expect(
      document.querySelector('[data-pinned-page-bar]')?.className,
    ).toContain('z-20');
    expect(screen.queryByRole('button', { name: 'Recipe actions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Discard draft' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save recipe' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'All recipes' })).toBe(back);
  });

  it('returns a saved recipe to its preview and offers Delete recipe in the menu', async () => {
    const user = userEvent.setup();
    const deleteRecipe = vi.fn(async () => undefined);
    renderEditor(
      <RecipeEditScreen recipeId={RECIPE_ID} />,
      stubApiClient({
        getRecipe: async () => recipe(),
        deleteRecipe,
      }),
    );

    const heading = await screen.findByRole('heading', { name: 'Edit recipe' });
    const back = screen.getByRole('link', { name: 'Back to recipe' });
    const save = screen.getByRole('button', { name: 'Save' });
    const menu = screen.getByRole('button', { name: 'Recipe actions' });
    expect(back.getAttribute('href')).toBe(`/recipes/${RECIPE_ID}`);
    expect(follows(back, heading)).toBe(true);
    expect(follows(heading, save)).toBe(true);
    expect(follows(save, menu)).toBe(true);
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();

    await user.click(menu);
    expect(
      screen.getByRole('menuitem', { name: 'Delete recipe' }),
    ).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Delete recipe' }));
    expect(deleteRecipe).not.toHaveBeenCalled();
    expect(
      await screen.findByRole('dialog', { name: 'Delete this recipe?' }),
    ).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(deleteRecipe).not.toHaveBeenCalled();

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

  it('asks before leaving unsaved editor changes from the back arrow', async () => {
    const user = userEvent.setup();
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Soup',
    );
    await user.click(screen.getByRole('link', { name: 'All recipes' }));
    expect(
      await screen.findByRole('dialog', { name: 'Save changes?' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'You have unsaved changes. Do you want to save them before leaving?',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stay' })).toBeTruthy();
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(navigation.push).not.toHaveBeenCalled();
    expect(
      (screen.getByRole('textbox', { name: /Title/ }) as HTMLInputElement)
        .value,
    ).toBe('Soup');

    await user.click(screen.getByRole('link', { name: 'All recipes' }));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(navigation.push).toHaveBeenCalledWith('/recipes');
  });

  it('saves a new recipe from the dialog and opens its preview after back', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async () =>
      recipe({ title: 'Soup', servings: '2', photo: null }),
    );
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Soup',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '2');
    await user.click(screen.getByRole('link', { name: 'All recipes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save changes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(createRecipe).toHaveBeenCalledOnce();
    });
    expect(navigation.push).toHaveBeenCalledWith(`/recipes/${RECIPE_ID}`);
    expect(navigation.push).not.toHaveBeenCalledWith('/recipes');
  });

  it('keeps the editor open when saving from the dialog is invalid', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn();
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Soup',
    );
    await user.click(screen.getByRole('link', { name: 'All recipes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save changes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Save changes?' }),
      ).toBeNull();
    });
    expect(screen.getByText('Servings is required.')).toBeTruthy();
    expect(createRecipe).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
    expect(
      (screen.getByRole('textbox', { name: /Title/ }) as HTMLInputElement)
        .value,
    ).toBe('Soup');
  });

  it('keeps the editor open when saving from the dialog fails', async () => {
    const user = userEvent.setup();
    const createRecipe = vi.fn(async () => {
      throw new ApiClientError('POST /recipes failed (503).', {
        status: 503,
        url: 'http://127.0.0.1:3001/recipes',
      });
    });
    renderEditor(<RecipeCreateScreen />, stubApiClient({ createRecipe }));

    await user.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Soup',
    );
    await user.type(screen.getByRole('textbox', { name: /Servings/ }), '2');
    await user.click(screen.getByRole('link', { name: 'All recipes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save changes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Save changes?' }),
      ).toBeNull();
    });
    expect(screen.getByText('Could not save this recipe.')).toBeTruthy();
    expect(navigation.push).not.toHaveBeenCalled();
    expect(
      (screen.getByRole('textbox', { name: /Title/ }) as HTMLInputElement)
        .value,
    ).toBe('Soup');
  });

  it('focuses the first invalid field after a failed save', async () => {
    const user = userEvent.setup();
    renderEditor(<RecipeCreateScreen />, stubApiClient());

    await screen.findByRole('heading', { name: 'New recipe' });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Title is required.')).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: 'Title' }),
    );
  });
});

function follows(first: Element, second: Element): boolean {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

function visibleLabelText(control: Element): string {
  const id = control.getAttribute('id');
  if (id === null) {
    throw new Error('Expected the control to have an id.');
  }
  const label = document.getElementById(`${id}-label`);
  if (label === null) {
    throw new Error(`Missing floating label for ${id}.`);
  }
  const clone = label.cloneNode(true);
  if (!(clone instanceof HTMLElement)) {
    throw new Error(`Expected a label element for ${id}.`);
  }
  for (const hidden of clone.querySelectorAll('.sr-only')) {
    hidden.remove();
  }
  return clone.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}
