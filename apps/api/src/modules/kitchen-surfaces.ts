import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';
import {
  FOOD_LOG_ENTRY_RESOURCE,
  MEAL_PLAN_ENTRY_RESOURCE,
  PANTRY_ITEM_RESOURCE,
  RECIPE_RESOURCE,
  foodLogRecordOwnership,
  householdRecordOwnership,
} from '../authorization/kitchen-record-access.js';
import { SHOPPING_ITEM_RESOURCE } from '../authorization/shopping-visibility.js';
import type {
  ExportRecord,
  ExportRegistration,
} from '../exports/export-types.js';
import type {
  SearchCandidate,
  SearchProviderRegistration,
} from '../search/search-types.js';
import type {
  WidgetCandidate,
  WidgetProviderRegistration,
  WidgetProviderResult,
} from '../widgets/widget-types.js';
import { foodLogManifest } from './food-log/food-log-manifest.js';
import type { FoodLogService } from './food-log/food-log.service.js';
import { mealPlanningManifest } from './meal-planning/meal-planning-manifest.js';
import type { MealPlanService } from './meal-planning/meal-plan.service.js';
import { pantryManifest } from './pantry/pantry-manifest.js';
import type { PantryService } from './pantry/pantry.service.js';
import { recipesManifest } from './recipes/recipes-manifest.js';
import type { RecipeService } from './recipes/recipe.service.js';
import type { SampleNotesService } from './sample/sample-notes.service.js';
import { shoppingManifest } from './shopping/shopping-manifest.js';
import type { ShoppingService } from './shopping/shopping.service.js';

interface KitchenServices {
  recipes?: RecipeService;
  pantry?: PantryService;
  mealPlan?: MealPlanService;
  shopping?: ShoppingService;
  foodLog?: FoodLogService;
  sample?: SampleNotesService;
}

const services: KitchenServices = {};

export function bindKitchenSurfaces(next: KitchenServices): void {
  Object.assign(services, next);
}

export function kitchenSearchProviders(): SearchProviderRegistration[] {
  return [
    searchProvider(
      recipesManifest(),
      'recipes:read',
      async (principal, query) => {
        const householdId = householdOf(principal);
        if (householdId === null || services.recipes === undefined) {
          return [];
        }
        const recipes = await services.recipes.search(
          { householdId },
          { query, tag: null, maxTotalMinutes: null },
          principal.userId ?? undefined,
        );
        return recipes.map((recipe) =>
          householdCandidate({
            id: recipe.id,
            title: recipe.title,
            householdId: recipe.householdId,
            resourceType: RECIPE_RESOURCE,
            record: recipe,
          }),
        );
      },
    ),
    searchProvider(pantryManifest(), 'pantry:read', async (principal) => {
      const householdId = householdOf(principal);
      if (householdId === null || services.pantry === undefined) {
        return [];
      }
      const listed = await services.pantry.listItems(
        householdId,
        {
          locationId: null,
          category: { kind: 'all' },
          expiringWithinDays: null,
          lowStock: false,
        },
        new Date(),
        principal.userId ?? undefined,
      );
      return listed.items.map((item) =>
        householdCandidate({
          id: item.id,
          title: item.name,
          householdId: item.householdId,
          resourceType: PANTRY_ITEM_RESOURCE,
          record: item,
        }),
      );
    }),
    searchProvider(shoppingManifest(), 'shopping:read', async (principal) => {
      const householdId = householdOf(principal);
      if (
        householdId === null ||
        services.shopping === undefined ||
        principal.userId === null
      ) {
        return [];
      }
      const items = await services.shopping.listVisibleHouseholdItems(
        householdId,
        principal.userId,
      );
      return items.map((item) =>
        householdCandidate({
          id: item.id,
          title: item.name,
          householdId: item.householdId,
          resourceType: SHOPPING_ITEM_RESOURCE,
          record: {
            ...item,
            createdById: item.createdBy,
            selectedUserIds: item.visibleUserIds,
          },
        }),
      );
    }),
    searchProvider(
      mealPlanningManifest(),
      'meal_plan:read',
      async (principal) => {
        const householdId = householdOf(principal);
        if (householdId === null || services.mealPlan === undefined) {
          return [];
        }
        const entries = await services.mealPlan.listAllEntries(
          householdId,
          principal.userId ?? undefined,
        );
        return entries.map((entry) =>
          householdCandidate({
            id: entry.id,
            title: entry.title ?? 'Meal',
            householdId: entry.householdId,
            resourceType: MEAL_PLAN_ENTRY_RESOURCE,
            record: entry,
          }),
        );
      },
    ),
    searchProvider(foodLogManifest(), 'food_log:read', async (principal) => {
      const householdId = householdOf(principal);
      if (householdId === null || services.foodLog === undefined) {
        return [];
      }
      const entries = await services.foodLog.list(
        householdId,
        {},
        principal.userId ?? undefined,
      );
      return entries.map((entry) => ({
        id: entry.id,
        title: entry.title ?? 'Food log entry',
        householdId: entry.householdId,
        resource: { type: FOOD_LOG_ENTRY_RESOURCE, id: entry.id },
        ownership: foodLogRecordOwnership(entry),
        sensitivity: entry.sensitivity,
        ownerUserId: entry.userId,
        fields: { title: entry.title ?? '' },
      }));
    }),
  ];
}

export function kitchenWidgets(): WidgetProviderRegistration[] {
  return [
    widgetProvider(recipesManifest(), async (principal) => {
      const householdId = householdOf(principal);
      if (householdId === null || services.recipes === undefined) {
        return { state: 'empty' };
      }
      const recipes = await services.recipes.search(
        { householdId },
        { query: null, tag: null, maxTotalMinutes: null },
        principal.userId ?? undefined,
      );
      return widgetRows(
        recipes.map((recipe) =>
          householdCandidate({
            id: recipe.id,
            title: recipe.title,
            householdId: recipe.householdId,
            resourceType: RECIPE_RESOURCE,
            record: recipe,
          }),
        ),
      );
    }),
    widgetProvider(foodLogManifest(), async (principal) => {
      const householdId = householdOf(principal);
      if (householdId === null || services.foodLog === undefined) {
        return { state: 'empty' };
      }
      const entries = await services.foodLog.list(
        householdId,
        {},
        principal.userId ?? undefined,
      );
      return widgetRows(
        entries.map((entry) => ({
          id: entry.id,
          title: entry.title ?? 'Food log entry',
          householdId: entry.householdId,
          resource: { type: FOOD_LOG_ENTRY_RESOURCE, id: entry.id },
          ownership: foodLogRecordOwnership(entry),
          sensitivity: entry.sensitivity,
          ownerUserId: entry.userId,
        })),
      );
    }),
  ];
}

export function kitchenExporters(): ExportRegistration[] {
  return [
    {
      moduleId: 'recipes',
      resourceType: RECIPE_RESOURCE,
      permission: 'recipes:read',
      load: async (principal, resourceId) => {
        const householdId = householdOf(principal);
        if (householdId === null || services.recipes === undefined) {
          return null;
        }
        try {
          const recipe = await services.recipes.get(
            { householdId },
            resourceId,
            principal.userId ?? undefined,
          );
          return exportRecord({
            moduleId: 'recipes',
            resourceType: RECIPE_RESOURCE,
            resourceId: recipe.id,
            householdId: recipe.householdId,
            sensitivity: recipe.sensitivity,
            ownership: householdRecordOwnership(recipe),
            ownerUserId: recipe.privacyControllerUserId,
            body: { id: recipe.id, title: recipe.title },
          });
        } catch {
          return null;
        }
      },
    },
    {
      moduleId: 'food-log',
      resourceType: FOOD_LOG_ENTRY_RESOURCE,
      permission: 'food_log:read',
      load: async (principal, resourceId) => {
        const householdId = householdOf(principal);
        if (householdId === null || services.foodLog === undefined) {
          return null;
        }
        try {
          const entry = await services.foodLog.get(
            householdId,
            resourceId,
            principal.userId ?? undefined,
          );
          return exportRecord({
            moduleId: 'food-log',
            resourceType: FOOD_LOG_ENTRY_RESOURCE,
            resourceId: entry.id,
            householdId: entry.householdId,
            sensitivity: entry.sensitivity,
            ownership: foodLogRecordOwnership(entry),
            ownerUserId: entry.userId,
            body: { id: entry.id, title: entry.title },
          });
        } catch {
          return null;
        }
      },
    },
    {
      moduleId: 'sample',
      resourceType: 'sample-note',
      permission: 'sample:read',
      load: async (principal, resourceId) => {
        const householdId = householdOf(principal);
        if (householdId === null || services.sample === undefined) {
          return null;
        }
        const note = await services.sample.findVisible(
          householdId,
          resourceId,
          principal.userId ?? undefined,
        );
        if (note === null) {
          return null;
        }
        return exportRecord({
          moduleId: 'sample',
          resourceType: 'sample-note',
          resourceId: note.id,
          householdId: note.householdId,
          sensitivity: note.sensitivity,
          ownership: householdRecordOwnership(note),
          ownerUserId: note.privacyControllerUserId ?? null,
          body: { id: note.id, title: note.title },
        });
      },
    },
  ];
}

function searchProvider(
  manifest: { id: string; searchProviders: readonly { id: string }[] },
  _permission: string,
  search: (
    principal: AuthorizationPrincipal,
    query: string,
  ) => Promise<readonly SearchCandidate[]>,
): SearchProviderRegistration {
  const contract = manifest.searchProviders[0];
  if (contract === undefined) {
    throw new Error(`Module ${manifest.id} is missing a search provider.`);
  }
  return {
    moduleId: manifest.id,
    contract: contract as SearchProviderRegistration['contract'],
    search: (context) => search(context.principal, context.query),
  };
}

function widgetProvider(
  manifest: { id: string; widgets: readonly { id: string }[] },
  provide: (principal: AuthorizationPrincipal) => Promise<WidgetProviderResult>,
): WidgetProviderRegistration {
  const contract = manifest.widgets[0];
  if (contract === undefined) {
    throw new Error(`Module ${manifest.id} is missing a widget.`);
  }
  return {
    moduleId: manifest.id,
    contract: contract as WidgetProviderRegistration['contract'],
    provide: (context) => provide(context.principal),
  };
}

function householdCandidate(input: {
  id: string;
  title: string;
  householdId: string;
  resourceType: string;
  record: {
    id: string;
    householdId: string;
    createdById?: string | null;
    createdBy?: string;
    visibility?: 'HOUSEHOLD' | 'PRIVATE' | 'SELECTED_USERS';
    privacyControllerUserId?: string | null;
    selectedUserIds?: readonly string[];
    sensitivity?: 'STANDARD' | 'SENSITIVE';
  };
}): SearchCandidate {
  return {
    id: input.id,
    title: input.title,
    householdId: input.householdId,
    resource: { type: input.resourceType, id: input.id },
    ownership: householdRecordOwnership(input.record),
    sensitivity: input.record.sensitivity ?? 'STANDARD',
    ownerUserId: input.record.privacyControllerUserId ?? null,
    fields: { title: input.title },
  };
}

function widgetRows(rows: readonly WidgetCandidate[]): WidgetProviderResult {
  if (rows.length === 0) {
    return { state: 'empty' };
  }
  return { state: 'ready', rows };
}

function householdOf(principal: AuthorizationPrincipal): string | null {
  const householdId = principal.activeHouseholdId;
  if (householdId === null || householdId.trim() === '') {
    return null;
  }
  return householdId;
}

function exportRecord(record: ExportRecord): ExportRecord {
  return record;
}

export function sampleSearchNoteCandidate(note: {
  id: string;
  title: string;
  householdId: string;
  createdById?: string | null;
  visibility?: 'HOUSEHOLD' | 'PRIVATE' | 'SELECTED_USERS';
  privacyControllerUserId?: string | null;
  sensitivity?: 'STANDARD' | 'SENSITIVE';
}): SearchCandidate {
  return householdCandidate({
    id: note.id,
    title: note.title,
    householdId: note.householdId,
    resourceType: 'sample-note',
    record: note,
  });
}
