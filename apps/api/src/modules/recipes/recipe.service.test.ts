import { describe, expect, it } from 'vitest';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import type { FoodService } from '../../catalog/food.service.js';
import type { FileAssetService } from '../../files/file-asset.service.js';
import { RecipeInputError, RecipeNotFoundError } from './recipe.error.js';
import type {
  RecipeDraft,
  RecipeRecord,
  RecipeScope,
  RecipeSearch,
  RecipeUpdate,
} from './recipe.js';
import { RecipeRepository } from './recipe.repository.js';
import { RecipeService } from './recipe.service.js';

const draft: RecipeDraft = {
  title: 'Soup',
  description: null,
  prepMinutes: 5,
  cookMinutes: 10,
  servings: '4',
  sourceUrl: null,
  unitSystem: null,
  tags: ['soup'],
  ingredients: [
    {
      quantity: '1',
      unit: 'cup',
      foodId: '11111111-1111-4111-8111-111111111111',
      name: 'broth',
      note: null,
    },
    {
      quantity: '1',
      unit: 'tablespoons',
      foodId: '11111111-1111-4111-8111-111111111111',
      name: 'oil',
      note: null,
    },
  ],
  steps: [{ text: 'Simmer.' }],
};

describe('RecipeService', () => {
  it('defaults moduleId to recipes and passes an explicit book through', async () => {
    const store = memoryStore();
    const service = new RecipeService(store.repo, foods().service, idleFiles());

    await service.create({ householdId: ' home ' }, draft, ' user ');
    await service.search(
      { householdId: 'home', moduleId: 'apothecary' },
      emptyFilter,
    );
    await service.get(
      { householdId: 'home', moduleId: '  apothecary  ' },
      'recipe-1',
    );

    expect(store.scopes.map((scope) => scope.moduleId)).toEqual([
      'recipes',
      'apothecary',
      'apothecary',
    ]);
    expect(store.scopes[0]?.householdId).toBe('home');
    expect(store.created[0]?.unit).toBe('tbsp');
    expect(store.actors).toEqual(['user']);
  });

  it('reads each linked food once through the catalog service', async () => {
    const store = memoryStore();
    const catalog = foods();
    const service = new RecipeService(store.repo, catalog.service, idleFiles());

    await service.create({ householdId: 'home' }, draft, 'user');

    expect(catalog.reads).toEqual([
      ['home', '11111111-1111-4111-8111-111111111111'],
    ]);
  });

  it('does not store a recipe when the food is not readable', async () => {
    const store = memoryStore();
    const service = new RecipeService(
      store.repo,
      foods(false).service,
      idleFiles(),
    );

    await expect(
      service.create({ householdId: 'home' }, draft, 'user'),
    ).rejects.toThrow(RecipeInputError);
    expect(store.created).toEqual([]);
  });

  it('does not look up foods when the unit is invalid or ingredients are unchanged', async () => {
    const store = memoryStore();
    const catalog = foods();
    const service = new RecipeService(store.repo, catalog.service, idleFiles());
    const invalid: RecipeDraft = {
      ...draft,
      ingredients: [{ ...draft.ingredients[0]!, unit: 'bushel' }],
    };

    await expect(
      service.create({ householdId: 'home' }, invalid, 'user'),
    ).rejects.toThrow(/units package/);
    await service.update(
      { householdId: 'home' },
      'recipe-1',
      {
        title: 'Stew',
      },
      'user',
    );

    expect(catalog.reads).toEqual([]);
    expect(store.updates).toEqual([{ moduleId: 'recipes', title: 'Stew' }]);
  });

  it('checks foods before replacing ingredient lines', async () => {
    const store = memoryStore();
    const catalog = foods();
    const service = new RecipeService(store.repo, catalog.service, idleFiles());

    await service.update(
      { householdId: 'home', moduleId: 'cleaning' },
      'recipe-1',
      {
        ingredients: [
          {
            quantity: '1',
            unit: 'g',
            foodId: '22222222-2222-4222-8222-222222222222',
            name: 'soda',
            note: null,
          },
        ],
      },
      'user',
    );

    expect(catalog.reads).toEqual([
      ['home', '22222222-2222-4222-8222-222222222222'],
    ]);
    expect(store.updates[0]?.moduleId).toBe('cleaning');
  });

  it('reports a missing recipe for this scope as not found', async () => {
    const store = memoryStore();
    const service = new RecipeService(store.repo, foods().service, idleFiles());

    await expect(
      service.get({ householdId: 'home' }, 'missing'),
    ).rejects.toBeInstanceOf(RecipeNotFoundError);
    await expect(
      service.remove(
        { householdId: 'home', moduleId: 'brewery' },
        'missing',
        'user',
      ),
    ).rejects.toBeInstanceOf(RecipeNotFoundError);
    expect(store.scopes.map((scope) => scope.moduleId)).toEqual([
      'recipes',
      'brewery',
    ]);
  });

  it('records a cook without rewriting recipe content', async () => {
    const store = memoryStore();
    const service = new RecipeService(store.repo, foods().service, idleFiles());
    const cookedAt = new Date('2026-12-20T18:30:00.000Z');

    const recorded = await service.recordCooked(
      { householdId: 'home' },
      'recipe-1',
      'cook',
      cookedAt,
    );

    expect(store.cooked).toEqual([cookedAt]);
    expect(store.updates).toEqual([]);
    expect(recorded.lastCookedAt).toEqual(cookedAt);
    expect(recorded.title).toBe('Soup');
  });

  it('rejects an empty household, module, or actor', async () => {
    const service = new RecipeService(
      memoryStore().repo,
      foods().service,
      idleFiles(),
    );

    await expect(
      service.search({ householdId: '  ' }, emptyFilter),
    ).rejects.toThrow(/household id is empty/);
    await expect(
      service.get({ householdId: 'home', moduleId: ' ' }, 'id'),
    ).rejects.toThrow(/module id is empty/);
    await expect(
      service.create({ householdId: 'home' }, draft, '  '),
    ).rejects.toThrow(/createdById is empty/);
  });
});

const emptyFilter: RecipeSearch = {
  query: null,
  tag: null,
  maxTotalMinutes: null,
};

function idleFiles(): FileAssetService {
  return {
    upload() {
      return Promise.reject(new Error('upload was not expected'));
    },
    delete() {
      return Promise.reject(new Error('delete was not expected'));
    },
    get() {
      return Promise.reject(new Error('get was not expected'));
    },
  } as unknown as FileAssetService;
}

function foods(visible = true): {
  service: FoodService;
  reads: Array<[string, string]>;
} {
  const reads: Array<[string, string]> = [];
  const service = {
    get(householdId: string, id: string) {
      reads.push([householdId, id]);
      if (!visible) {
        return Promise.reject(new FoodNotFoundError(id));
      }
      return Promise.resolve({ id });
    },
  } as unknown as FoodService;
  return { service, reads };
}

function memoryStore(): {
  repo: RecipeRepository;
  scopes: RecipeScope[];
  created: Array<{ unit: string }>;
  actors: string[];
  updates: Array<{ moduleId: string; title?: string }>;
  cooked: Date[];
} {
  const scopes: RecipeScope[] = [];
  const created: Array<{ unit: string }> = [];
  const actors: string[] = [];
  const updates: Array<{ moduleId: string; title?: string }> = [];
  const cooked: Date[] = [];
  const record = (scope: RecipeScope): RecipeRecord => ({
    id: 'recipe-1',
    householdId: scope.householdId,
    moduleId: scope.moduleId,
    title: 'Soup',
    description: null,
    prepMinutes: 5,
    cookMinutes: 10,
    servings: '4',
    sourceUrl: null,
    unitSystem: null,
    tags: ['soup'],
    photoFileAssetId: null,
    ingredients: [],
    steps: [],
    ingredientHeadings: [],
    stepHeadings: [],
    extraTimes: [],
    createdById: 'user',
    ownershipScope: 'HOUSEHOLD',
    visibility: 'HOUSEHOLD',
    privacyControllerUserId: 'user',
    sensitivity: 'STANDARD',
    lastCookedAt: null,
    createdAt: new Date('2026-12-21T00:00:00.000Z'),
    updatedAt: new Date('2026-12-21T00:00:00.000Z'),
  });
  const repo = {
    search(scope: RecipeScope) {
      scopes.push(scope);
      return Promise.resolve([]);
    },
    find(scope: RecipeScope, id: string) {
      scopes.push(scope);
      return Promise.resolve(id === 'recipe-1' ? record(scope) : null);
    },
    create(scope: RecipeScope, input: RecipeDraft, createdById: string) {
      scopes.push(scope);
      actors.push(createdById);
      const ingredient = input.ingredients[1] ?? input.ingredients[0];
      if (ingredient !== undefined) {
        created.push({ unit: ingredient.unit });
      }
      return Promise.resolve(record(scope));
    },
    update(scope: RecipeScope, _id: string, update: RecipeUpdate) {
      scopes.push(scope);
      updates.push({
        moduleId: scope.moduleId,
        ...(update.title === undefined ? {} : { title: update.title }),
      });
      return Promise.resolve(record(scope));
    },
    setLastCookedAt(scope: RecipeScope, id: string, lastCookedAt: Date) {
      scopes.push(scope);
      cooked.push(lastCookedAt);
      return Promise.resolve(
        id === 'recipe-1' ? { ...record(scope), lastCookedAt } : null,
      );
    },
    remove(scope: RecipeScope) {
      scopes.push(scope);
      return Promise.resolve(false);
    },
    findActiveSubRecipeParents() {
      return Promise.resolve([]);
    },
    listSubRecipeIds() {
      return Promise.resolve([]);
    },
  } as unknown as RecipeRepository;
  return { repo, scopes, created, actors, updates, cooked };
}
