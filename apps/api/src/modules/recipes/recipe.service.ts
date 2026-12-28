import { Injectable, Optional } from '@nestjs/common';
import type { HouseholdRecordVisibility } from '@vita/contracts';
import { recordChange } from '../../audit/record-change.js';
import { AuditService } from '../../audit/audit.service.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import {
  RECIPE_RESOURCE,
  RecordHiddenError,
  assertCanAccessRecord,
  filterHouseholdRecords,
  householdRecordOwnership,
} from '../../authorization/kitchen-record-access.js';
import { PrivacyControllerService } from '../../authorization/privacy-controller.service.js';
import { auditRecorder } from '../../audit/record-change.js';
import { userActor } from '../../audit/audit-types.js';
import { SensitivityService } from '../../sensitivity/sensitivity.service.js';
import { isSensitive } from '../../sensitivity/sensitivity-rule.js';
import type {
  FoodRecord,
  RecipeNutritionResponse,
  RecipePhoto,
} from '@vita/types';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import { FoodService } from '../../catalog/food.service.js';
import { FileAssetNotFoundError } from '../../files/file-asset.repository.js';
import {
  FileAssetService,
  type FileActor,
} from '../../files/file-asset.service.js';
import {
  buildRecipeNutrition,
  collectRecipeFoodIds,
} from './recipe-nutrition.js';
import {
  RecipeInUseError,
  RecipeNotFoundError,
  RecipePhotoCleanupError,
  RecipePhotoMissingError,
  RecipePhotoNotFoundError,
  RecipeInputError,
} from './recipe.error.js';
import {
  assertNoSubRecipeCycle,
  assertSubRecipeDepth,
  collectSubRecipeIds,
  scaleIngredientRecord,
  subRecipeScale,
  toSubRecipeView,
} from './recipe-sub-recipe.js';
import type {
  RecipeDraft,
  RecipeIngredientDraft,
  RecipeIngredientRecord,
  RecipeRecord,
  RecipeScope,
  RecipeScopeInput,
  RecipeSearch,
  RecipeUpdate,
} from './recipe.js';
import { resolveRecipeScope } from './recipe-scope.js';
import { toRecipePhoto } from './recipe-photo.js';
import { RecipeRepository } from './recipe.repository.js';
import {
  assertHeadingIndexes,
  normalizeRecipeDraft,
  normalizeRecipeUpdate,
} from './recipe-validation.js';

/**
 * Shared recipe engine.
 * `moduleId` defaults to `recipes`. Phase 1 HTTP passes only the session
 * household, so kitchen routes cannot see another book. A later module calls
 * this service with its own module id. Foods are read through FoodService.
 */
@Injectable()
export class RecipeService {
  constructor(
    private readonly recipes: RecipeRepository,
    private readonly foods: FoodService,
    private readonly files: FileAssetService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly authorization?: AuthorizationService,
    @Optional() private readonly privacy?: PrivacyControllerService,
    @Optional() private readonly sensitivity?: SensitivityService,
  ) {}

  async search(
    scope: RecipeScopeInput,
    filter: RecipeSearch,
    actorUserId?: string,
  ): Promise<RecipeRecord[]> {
    const resolved = resolveRecipeScope(scope);
    const recipes = await this.recipes.search(resolved, filter);
    return this.visibleRecipes(resolved.householdId, recipes, actorUserId);
  }

  async get(
    scope: RecipeScopeInput,
    id: string,
    actorUserId?: string,
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const recipe = await this.recipes.find(resolved, id);
    if (recipe === null) {
      throw new RecipeNotFoundError();
    }
    await this.assertVisible(resolved, recipe, actorUserId, 'recipes:read');
    if (actorUserId !== undefined) {
      await this.recordSensitiveRead(resolved.householdId, actorUserId, recipe);
    }
    return this.hydrateSubRecipes(resolved, recipe, actorUserId);
  }

  async create(
    scope: RecipeScopeInput,
    draft: RecipeDraft,
    createdById: string,
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const actorId = requireActor(createdById);
    const normalized = normalizeRecipeDraft(draft);
    await this.requireReadableFoods(
      resolved.householdId,
      normalized.ingredients,
    );
    await this.requireReadableSubRecipes(
      resolved,
      normalized.ingredients,
      actorId,
    );
    await this.assertIngredientCycles(resolved, null, normalized.ingredients);
    const created = await this.recipes.create(resolved, normalized, actorId);
    await this.privacy?.ensureController({
      householdId: resolved.householdId,
      moduleId: resolved.moduleId,
      resourceType: RECIPE_RESOURCE,
      resourceId: created.id,
      createdById: actorId,
    });
    await recordChange(this.audit, {
      actorUserId: actorId,
      action: 'CREATED',
      resourceType: 'recipe',
      resourceId: created.id,
      moduleId: resolved.moduleId,
      householdId: resolved.householdId,
    });
    return this.hydrateSubRecipes(resolved, created, actorId);
  }

  async update(
    scope: RecipeScopeInput,
    id: string,
    update: RecipeUpdate,
    actorUserId: string,
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const actorId = requireActor(actorUserId);
    const normalized = normalizeRecipeUpdate(update);
    if (normalized.ingredients !== undefined) {
      await this.requireReadableFoods(
        resolved.householdId,
        normalized.ingredients,
      );
      await this.requireReadableSubRecipes(
        resolved,
        normalized.ingredients,
        actorId,
      );
      await this.assertIngredientCycles(resolved, id, normalized.ingredients);
    }
    const existing = await this.recipes.find(resolved, id);
    if (existing === null) {
      throw new RecipeNotFoundError();
    }
    if (
      normalized.ingredientHeadings !== undefined &&
      normalized.ingredients === undefined
    ) {
      assertHeadingIndexes(
        normalized.ingredientHeadings,
        existing.ingredients.length,
        'Ingredient',
      );
    }
    if (
      normalized.stepHeadings !== undefined &&
      normalized.steps === undefined
    ) {
      assertHeadingIndexes(
        normalized.stepHeadings,
        existing.steps.length,
        'Step',
      );
    }
    await this.assertVisible(resolved, existing, actorId, 'recipes:write');
    const recipe = await this.recipes.update(resolved, id, normalized, actorId);
    if (recipe === null) {
      throw new RecipeNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: actorId,
      action: 'UPDATED',
      resourceType: 'recipe',
      resourceId: recipe.id,
      moduleId: resolved.moduleId,
      householdId: resolved.householdId,
    });
    return this.hydrateSubRecipes(resolved, recipe, actorId);
  }

  /**
   * Record that the recipe was cooked. Defaults to now. Does not change
   * recipe content, `updatedAt`, or `updatedById`, and does not deduct
   * pantry stock or write a Food Log entry.
   */
  async recordCooked(
    scope: RecipeScopeInput,
    id: string,
    actorUserId: string,
    cookedAt: Date = new Date(),
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const actorId = requireActor(actorUserId);
    const existing = await this.get(scope, id, actorId);
    const recipe = await this.recipes.setLastCookedAt(
      resolved,
      existing.id,
      cookedAt,
    );
    if (recipe === null) {
      throw new RecipeNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: actorId,
      action: 'UPDATED',
      resourceType: 'recipe',
      resourceId: recipe.id,
      moduleId: resolved.moduleId,
      householdId: resolved.householdId,
      sensitivity: recipe.sensitivity,
    });
    return this.hydrateSubRecipes(resolved, recipe, actorId);
  }

  async remove(
    scope: RecipeScopeInput,
    id: string,
    actorUserId: string,
  ): Promise<void> {
    const resolved = resolveRecipeScope(scope);
    const actor = fileActor(resolved.householdId, actorUserId);
    const existing = await this.get(scope, id, actorUserId);
    const parents = await this.recipes.findActiveSubRecipeParents(
      resolved,
      existing.id,
    );
    if (parents.length > 0) {
      throw new RecipeInUseError();
    }
    if (existing.photoFileAssetId !== null) {
      await this.deletePhotoAsset(
        actor,
        existing.photoFileAssetId,
        'The recipe photo could not be removed',
      );
    }
    const removed = await this.recipes.remove(resolved, id, actor.userId);
    if (!removed) {
      throw new RecipeNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: actor.userId,
      action: 'DELETED',
      resourceType: 'recipe',
      resourceId: id,
      moduleId: resolved.moduleId,
      householdId: resolved.householdId,
    });
  }

  /**
   * Upload a household photo and store its FileAsset id on the recipe.
   * A recipe that already has a photo keeps the new one and the previous
   * asset is deleted. The upload is discarded when the recipe cannot be updated.
   */
  async attachPhoto(
    scope: RecipeScopeInput,
    id: string,
    actorUserId: string,
    upload: { bytes: Buffer; declaredMime: string | null },
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const actor = fileActor(resolved.householdId, actorUserId);
    const existing = await this.get(scope, id, actorUserId);
    const created = await this.files.upload(actor, upload.bytes, {
      personal: false,
      declaredMime: upload.declaredMime,
      owner: {
        ownerModuleId: resolved.moduleId,
        ownerResourceType: RECIPE_RESOURCE,
        ownerResourceId: existing.id,
        sensitivity: existing.sensitivity,
      },
    });
    const updated = await this.storeUploadedPhoto(
      actor,
      resolved,
      id,
      created.id,
    );
    const previous = existing.photoFileAssetId;
    if (previous !== null && previous !== created.id) {
      await this.deletePhotoAsset(
        actor,
        previous,
        'The recipe photo was replaced, but the previous photo could not be removed',
      );
    }
    return this.hydrateSubRecipes(resolved, updated, actor.userId);
  }

  /** Clear the recipe photo and delete its FileAsset. */
  async removePhoto(
    scope: RecipeScopeInput,
    id: string,
    actorUserId: string,
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const actor = fileActor(resolved.householdId, actorUserId);
    const existing = await this.get(scope, id, actorUserId);
    const previous = existing.photoFileAssetId;
    if (previous === null) {
      throw new RecipePhotoNotFoundError();
    }
    await this.deletePhotoAsset(
      actor,
      previous,
      'The recipe photo could not be removed',
    );
    const updated = await this.recipes.setPhoto(
      resolved,
      id,
      null,
      actor.userId,
    );
    if (updated === null) {
      throw new RecipeNotFoundError();
    }
    return this.hydrateSubRecipes(resolved, updated, actor.userId);
  }

  async readPhoto(
    actor: { userId: string; householdId: string },
    recipe: RecipeRecord,
  ): Promise<RecipePhoto | null> {
    const photoId = recipe.photoFileAssetId;
    if (photoId === null) {
      return null;
    }
    return this.loadPhoto(
      fileActor(actor.householdId, actor.userId),
      recipe.id,
      photoId,
    );
  }

  async readPhotos(
    actor: { userId: string; householdId: string },
    recipes: readonly RecipeRecord[],
  ): Promise<Map<string, RecipePhoto | null>> {
    const fileActorValue = fileActor(actor.householdId, actor.userId);
    const photos = new Map<string, RecipePhoto | null>();
    const loaded = new Map<string, RecipePhoto>();
    for (const recipe of recipes) {
      const photoId = recipe.photoFileAssetId;
      if (photoId === null) {
        photos.set(recipe.id, null);
        continue;
      }
      const cached = loaded.get(photoId);
      if (cached !== undefined) {
        photos.set(recipe.id, cached);
        continue;
      }
      const photo = await this.loadPhoto(fileActorValue, recipe.id, photoId);
      loaded.set(photoId, photo);
      photos.set(recipe.id, photo);
    }
    return photos;
  }

  /**
   * Totals and per-serving values for the recipe's current ingredients.
   * `servingsOverride` changes only the per-serving divisor.
   */
  async changeVisibility(
    scope: RecipeScopeInput,
    id: string,
    actorUserId: string,
    householdRole: 'ADMIN' | 'MEMBER',
    visibility: HouseholdRecordVisibility,
    selectedUserIds: readonly string[] = [],
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const actorId = requireActor(actorUserId);
    const recipe = await this.get(scope, id, actorId);
    const createdById = recipe.privacyControllerUserId ?? recipe.createdById;
    if (createdById === null || createdById.trim() === '') {
      throw new RecipeNotFoundError();
    }
    if (this.privacy === undefined) {
      throw new Error('Recipe privacy controller is not available.');
    }
    await this.privacy.changeVisibility({
      actorUserId: actorId,
      householdId: resolved.householdId,
      householdRole,
      moduleId: resolved.moduleId,
      resourceType: RECIPE_RESOURCE,
      resourceId: recipe.id,
      createdById,
      visibility,
      selectedUserIds,
    });
    const saved = await this.recipes.setVisibility(
      resolved,
      id,
      visibility,
      actorId,
    );
    if (saved === null) {
      throw new RecipeNotFoundError();
    }
    return this.hydrateSubRecipes(resolved, saved, actorId);
  }

  async changeSensitivity(
    scope: RecipeScopeInput,
    id: string,
    actorUserId: string,
    next: unknown,
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const actorId = requireActor(actorUserId);
    const recipe = await this.get(scope, id, actorId);
    await this.assertVisible(resolved, recipe, actorId, 'recipes:write');
    const sensitivity =
      this.sensitivity === undefined
        ? recipe.sensitivity
        : this.sensitivity.forChange(
            resolved.moduleId,
            recipe.sensitivity,
            next,
          );
    const saved = await this.recipes.setSensitivity(
      resolved,
      id,
      sensitivity,
      actorId,
    );
    if (saved === null) {
      throw new RecipeNotFoundError();
    }
    if (saved.photoFileAssetId !== null) {
      await this.files.bindOwner(
        fileActor(resolved.householdId, actorId),
        saved.photoFileAssetId,
        {
          ownerModuleId: resolved.moduleId,
          ownerResourceType: RECIPE_RESOURCE,
          ownerResourceId: saved.id,
          sensitivity: saved.sensitivity,
        },
      );
    }
    await recordChange(this.audit, {
      actorUserId: actorId,
      action: 'UPDATED',
      resourceType: 'recipe',
      resourceId: saved.id,
      moduleId: resolved.moduleId,
      householdId: resolved.householdId,
      sensitivity: saved.sensitivity,
    });
    return this.hydrateSubRecipes(resolved, saved, actorId);
  }

  async nutrition(
    scope: RecipeScopeInput,
    id: string,
    servingsOverride?: string,
    actorUserId?: string,
  ): Promise<RecipeNutritionResponse> {
    const visible = await this.get(scope, id, actorUserId);
    const stored = await this.recipes.find(
      resolveRecipeScope(scope),
      visible.id,
    );
    if (stored === null) {
      throw new RecipeNotFoundError();
    }
    const nested = await this.loadNutritionTree(
      resolveRecipeScope(scope),
      stored,
      actorUserId,
    );
    const foods = await this.readLinkedFoods(stored, nested);
    return buildRecipeNutrition(stored, foods, servingsOverride, nested);
  }

  private async visibleRecipes(
    householdId: string,
    recipes: readonly RecipeRecord[],
    actorUserId?: string,
  ): Promise<RecipeRecord[]> {
    if (this.authorization === undefined || actorUserId === undefined) {
      return [...recipes];
    }
    return filterHouseholdRecords(this.authorization, {
      userId: actorUserId,
      householdId,
      moduleId: 'recipes',
      permission: 'recipes:read',
      resourceType: RECIPE_RESOURCE,
      records: recipes,
    });
  }

  private async assertVisible(
    scope: { householdId: string; moduleId: string },
    recipe: RecipeRecord,
    actorUserId: string | undefined,
    permission: 'recipes:read' | 'recipes:write',
  ): Promise<void> {
    if (this.authorization === undefined || actorUserId === undefined) {
      return;
    }
    try {
      await assertCanAccessRecord(this.authorization, {
        userId: actorUserId,
        householdId: scope.householdId,
        moduleId: 'recipes',
        permission,
        resourceType: RECIPE_RESOURCE,
        resourceId: recipe.id,
        ownership: householdRecordOwnership(recipe),
      });
    } catch (error: unknown) {
      if (error instanceof RecordHiddenError) {
        throw new RecipeNotFoundError();
      }
      throw error;
    }
  }

  private async recordSensitiveRead(
    householdId: string,
    actorUserId: string,
    recipe: RecipeRecord,
  ): Promise<void> {
    if (!isSensitive(recipe.sensitivity)) {
      return;
    }
    await auditRecorder(this.audit).recordRead({
      actor: userActor(actorUserId),
      resourceType: 'recipe',
      resourceId: recipe.id,
      moduleId: 'recipes',
      householdId,
      ownerUserId: recipe.privacyControllerUserId,
      sensitivity: 'SENSITIVE',
      readKind: 'sensitive',
    });
  }

  private async readLinkedFoods(
    recipe: RecipeRecord,
    nested: ReadonlyMap<string, RecipeRecord> = new Map(),
  ): Promise<FoodRecord[]> {
    const foods: FoodRecord[] = [];
    const seen = new Set<string>();
    for (const foodId of collectRecipeFoodIds(recipe, nested)) {
      if (seen.has(foodId)) {
        continue;
      }
      seen.add(foodId);
      try {
        foods.push(await this.foods.get(recipe.householdId, foodId));
      } catch (error: unknown) {
        if (error instanceof FoodNotFoundError) {
          continue;
        }
        throw error;
      }
    }
    return foods;
  }

  private async requireReadableSubRecipes(
    scope: RecipeScope,
    ingredients: readonly RecipeIngredientDraft[],
    actorUserId: string,
  ): Promise<void> {
    const seen = new Set<string>();
    for (const ingredient of ingredients) {
      const subRecipeId = ingredient.subRecipeId ?? null;
      if (subRecipeId === null || seen.has(subRecipeId)) {
        continue;
      }
      seen.add(subRecipeId);
      const linked = await this.recipes.find(scope, subRecipeId);
      if (linked === null) {
        throw new RecipeInputError('Sub-recipe was not found.');
      }
      try {
        await this.assertVisible(scope, linked, actorUserId, 'recipes:read');
      } catch (error: unknown) {
        if (error instanceof RecipeNotFoundError) {
          throw new RecipeInputError('Sub-recipe was not found.');
        }
        throw error;
      }
    }
  }

  private async assertIngredientCycles(
    scope: RecipeScope,
    parentId: string | null,
    ingredients: readonly RecipeIngredientDraft[],
  ): Promise<void> {
    const subRecipeIds = ingredients
      .map((ingredient) => ingredient.subRecipeId ?? null)
      .filter((id): id is string => id !== null);
    await assertNoSubRecipeCycle(parentId, subRecipeIds, (recipeId) =>
      this.recipes.listSubRecipeIds(scope, recipeId),
    );
  }

  private async hydrateSubRecipes(
    scope: RecipeScope,
    recipe: RecipeRecord,
    actorUserId: string | undefined,
  ): Promise<RecipeRecord> {
    return {
      ...recipe,
      ingredients: await this.hydrateIngredients(
        scope,
        recipe.ingredients,
        actorUserId,
        '1',
        0,
        new Set([recipe.id]),
      ),
    };
  }

  private async hydrateIngredients(
    scope: RecipeScope,
    ingredients: readonly RecipeIngredientRecord[],
    actorUserId: string | undefined,
    parentScale: string,
    depth: number,
    visiting: Set<string>,
  ): Promise<RecipeIngredientRecord[]> {
    const hydrated: RecipeIngredientRecord[] = [];
    for (const ingredient of ingredients) {
      if (ingredient.subRecipeId === null) {
        hydrated.push({ ...ingredient, subRecipe: null });
        continue;
      }
      const linked = await this.readAccessibleSubRecipe(
        scope,
        ingredient.subRecipeId,
        actorUserId,
      );
      if (linked === null || visiting.has(linked.id)) {
        hydrated.push({ ...ingredient, subRecipe: null });
        continue;
      }
      assertSubRecipeDepth(depth + 1);
      const scale = multiplyScaleSafe(
        parentScale,
        subRecipeScale(ingredient.quantity, ingredient.unit, linked.servings),
      );
      const nextVisiting = new Set(visiting);
      nextVisiting.add(linked.id);
      if (actorUserId !== undefined) {
        await this.recordSensitiveRead(scope.householdId, actorUserId, linked);
      }
      const scaled = linked.ingredients.map((line) =>
        scaleIngredientRecord(line, scale),
      );
      hydrated.push({
        ...ingredient,
        subRecipe: toSubRecipeView(
          linked,
          scale,
          await this.hydrateIngredients(
            scope,
            scaled,
            actorUserId,
            // Nested lines are already scaled to this use, so the next
            // level multiplies only by its own batch or serving amount.
            '1',
            depth + 1,
            nextVisiting,
          ),
        ),
      });
    }
    return hydrated;
  }

  private async readAccessibleSubRecipe(
    scope: RecipeScope,
    id: string,
    actorUserId: string | undefined,
  ): Promise<RecipeRecord | null> {
    const recipe = await this.recipes.find(scope, id);
    if (recipe === null) {
      return null;
    }
    try {
      await this.assertVisible(scope, recipe, actorUserId, 'recipes:read');
      return recipe;
    } catch (error: unknown) {
      if (error instanceof RecipeNotFoundError) {
        return null;
      }
      throw error;
    }
  }

  private async loadNutritionTree(
    scope: RecipeScope,
    recipe: RecipeRecord,
    actorUserId: string | undefined,
  ): Promise<Map<string, RecipeRecord>> {
    const nested = new Map<string, RecipeRecord>();
    await this.collectNutritionRecipes(
      scope,
      recipe,
      actorUserId,
      nested,
      new Set([recipe.id]),
      0,
    );
    return nested;
  }

  private async collectNutritionRecipes(
    scope: RecipeScope,
    recipe: RecipeRecord,
    actorUserId: string | undefined,
    nested: Map<string, RecipeRecord>,
    visiting: Set<string>,
    depth: number,
  ): Promise<void> {
    for (const subRecipeId of collectSubRecipeIds(recipe)) {
      if (visiting.has(subRecipeId) || nested.has(subRecipeId)) {
        continue;
      }
      const linked = await this.readAccessibleSubRecipe(
        scope,
        subRecipeId,
        actorUserId,
      );
      if (linked === null) {
        continue;
      }
      assertSubRecipeDepth(depth + 1);
      nested.set(linked.id, linked);
      const nextVisiting = new Set(visiting);
      nextVisiting.add(linked.id);
      await this.collectNutritionRecipes(
        scope,
        linked,
        actorUserId,
        nested,
        nextVisiting,
        depth + 1,
      );
    }
  }

  private async loadPhoto(
    actor: FileActor,
    recipeId: string,
    photoId: string,
  ): Promise<RecipePhoto> {
    try {
      return toRecipePhoto(await this.files.get(actor, photoId));
    } catch (error: unknown) {
      if (error instanceof FileAssetNotFoundError) {
        throw new RecipePhotoMissingError(recipeId);
      }
      throw error;
    }
  }

  private async deletePhotoAsset(
    actor: FileActor,
    photoId: string,
    failure: string,
  ): Promise<void> {
    try {
      await this.files.delete(actor, photoId);
    } catch (error: unknown) {
      // The asset is already gone, so the recipe no longer has that photo.
      if (error instanceof FileAssetNotFoundError) {
        return;
      }
      const detail = error instanceof Error ? error.message : 'Cleanup failed.';
      throw new RecipePhotoCleanupError(`${failure}: ${detail}`, {
        cause: error,
      });
    }
  }

  private async storeUploadedPhoto(
    actor: FileActor,
    scope: { householdId: string; moduleId: string },
    recipeId: string,
    photoId: string,
  ): Promise<RecipeRecord> {
    try {
      const updated = await this.recipes.setPhoto(
        scope,
        recipeId,
        photoId,
        actor.userId,
      );
      if (updated === null) {
        throw new RecipeNotFoundError();
      }
      return updated;
    } catch (error: unknown) {
      return this.discardNewPhoto(actor, photoId, error);
    }
  }

  private async discardNewPhoto(
    actor: FileActor,
    photoId: string,
    error: unknown,
  ): Promise<never> {
    try {
      await this.files.delete(actor, photoId);
    } catch (cleanup: unknown) {
      const reason =
        error instanceof Error ? error.message : 'Photo upload failed.';
      const extra =
        cleanup instanceof Error ? cleanup.message : 'Cleanup failed.';
      throw new RecipePhotoCleanupError(
        `${reason} The new photo could not be removed: ${extra}`,
        { cause: cleanup },
      );
    }
    throw error;
  }

  private async requireReadableFoods(
    householdId: string,
    ingredients: readonly RecipeIngredientDraft[],
  ): Promise<void> {
    const seen = new Set<string>();
    for (const ingredient of ingredients) {
      const foodId = ingredient.foodId;
      if (foodId === null || seen.has(foodId)) {
        continue;
      }
      seen.add(foodId);
      try {
        await this.foods.get(householdId, foodId);
      } catch (error: unknown) {
        if (error instanceof FoodNotFoundError) {
          throw new RecipeInputError('Ingredient food was not found.');
        }
        throw error;
      }
    }
  }
}

function multiplyScaleSafe(left: string, right: string): string {
  const value = Number(left) * Number(right);
  if (!Number.isFinite(value) || value <= 0) {
    return right;
  }
  const text = value.toFixed(6).replace(/\.?0+$/, '');
  return text === '' ? right : text;
}

function requireActor(createdById: string): string {
  const trimmed = createdById.trim();
  if (trimmed === '') {
    throw new Error('Recipe createdById is empty.');
  }
  return trimmed;
}

function fileActor(householdId: string, userId: string): FileActor {
  const actorId = userId.trim();
  if (actorId === '') {
    throw new Error('Recipe actor id is empty.');
  }
  return { userId: actorId, householdId };
}
