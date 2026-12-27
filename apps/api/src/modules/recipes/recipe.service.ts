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
import { buildRecipeNutrition } from './recipe-nutrition.js';
import {
  RecipeNotFoundError,
  RecipePhotoCleanupError,
  RecipePhotoMissingError,
  RecipePhotoNotFoundError,
  RecipeInputError,
} from './recipe.error.js';
import type {
  RecipeDraft,
  RecipeIngredientDraft,
  RecipeRecord,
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
    return recipe;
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
    return created;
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
    return recipe;
  }

  async remove(
    scope: RecipeScopeInput,
    id: string,
    actorUserId: string,
  ): Promise<void> {
    const resolved = resolveRecipeScope(scope);
    const actor = fileActor(resolved.householdId, actorUserId);
    const existing = await this.get(scope, id, actorUserId);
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
    return updated;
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
    return updated;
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
    return saved;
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
    return saved;
  }

  async nutrition(
    scope: RecipeScopeInput,
    id: string,
    servingsOverride?: string,
    actorUserId?: string,
  ): Promise<RecipeNutritionResponse> {
    const recipe = await this.get(scope, id, actorUserId);
    const foods = await this.readLinkedFoods(recipe);
    return buildRecipeNutrition(recipe, foods, servingsOverride);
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

  private async readLinkedFoods(recipe: RecipeRecord): Promise<FoodRecord[]> {
    const foods: FoodRecord[] = [];
    const seen = new Set<string>();
    for (const ingredient of recipe.ingredients) {
      const foodId = ingredient.foodId;
      if (foodId === null || seen.has(foodId)) {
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
