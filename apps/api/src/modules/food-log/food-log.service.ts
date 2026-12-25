import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service.js';
import { auditRecorder, recordChange } from '../../audit/record-change.js';
import { userActor } from '../../audit/audit-types.js';
import type {
  FoodLogFoodSummary,
  FoodLogPhoto,
  FoodLogRecipeSummary,
  FoodLogTotalsResponse,
  FoodRecord,
} from '@vita/types';
import { AuthorizationDeniedError } from '../../authorization/authorization-decision.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { SensitivityService } from '../../sensitivity/sensitivity.service.js';
import {
  FOOD_LOG_ENTRY_RESOURCE,
  RecordHiddenError,
  assertCanAccessRecord,
  filterFoodLogRecords,
  foodLogRecordOwnership,
} from '../../authorization/kitchen-record-access.js';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import { FoodService } from '../../catalog/food.service.js';
import { FileAssetNotFoundError } from '../../files/file-asset.repository.js';
import {
  FileAssetService,
  type FileActor,
} from '../../files/file-asset.service.js';
import { HouseholdRepository } from '../../repository/household.repository.js';
import { RecipeNotFoundError } from '../recipes/recipe.error.js';
import { RECIPES_MODULE_ID } from '../recipes/recipe.js';
import type { RecipeRecord } from '../recipes/recipe.js';
import { RecipeService } from '../recipes/recipe.service.js';
import { utcDayEnd, utcDayStart } from './food-log-dates.js';
import {
  snapshotFoodNutrition,
  snapshotFreeTextNutrition,
  snapshotRecipeNutrition,
} from './food-log-nutrition.js';
import { toFoodLogPhoto } from './food-log-photo.js';
import { aggregateFoodLogTotals } from './food-log-totals.js';
import {
  FOOD_LOG_USER_NOT_MEMBER,
  FoodLogEntryNotFoundError,
  FoodLogInputError,
  FoodLogPhotoCleanupError,
  FoodLogPhotoMissingError,
  FoodLogPhotoNotFoundError,
} from './food-log.error.js';
import type {
  FoodLogEntryDraft,
  FoodLogEntryRecord,
  FoodLogEntryUpdate,
  FoodLogListFilter,
} from './food-log.js';
import { FoodLogRepository } from './food-log.repository.js';
import {
  assertFoodLogContent,
  assertFoodMeasure,
} from './food-log-validation.js';

/**
 * Household food log.
 * Recipes, foods, and photos are read through their owning services.
 * This service does not query those tables.
 * New entries are Personal, owned by the person the entry is about.
 * Photos are personal FileAssets owned by the entry's user.
 */
@Injectable()
export class FoodLogService {
  constructor(
    private readonly entries: FoodLogRepository,
    private readonly recipes: RecipeService,
    private readonly foods: FoodService,
    private readonly files: FileAssetService,
    private readonly households: HouseholdRepository,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly authorization?: AuthorizationService,
    @Optional() private readonly sensitivity?: SensitivityService,
  ) {}

  async list(
    householdId: string,
    filter: FoodLogListFilter,
    actorUserId?: string,
  ): Promise<FoodLogEntryRecord[]> {
    if (filter.userId !== undefined) {
      await this.requireMember(householdId, filter.userId);
    }
    const rows = await this.entries.list(householdId, filter);
    const visible =
      actorUserId === undefined
        ? rows
        : await this.visibleEntries(householdId, actorUserId, rows);
    if (actorUserId !== undefined) {
      for (const entry of visible) {
        await this.recordPersonalRead(householdId, actorUserId, entry);
      }
    }
    return visible;
  }

  async get(
    householdId: string,
    id: string,
    actorUserId?: string,
  ): Promise<FoodLogEntryRecord> {
    const entry = await this.entries.find(householdId, id);
    if (entry === null) {
      throw new FoodLogEntryNotFoundError();
    }
    if (actorUserId !== undefined) {
      await this.assertVisible(
        householdId,
        actorUserId,
        entry,
        'food_log:read',
      );
      await this.recordPersonalRead(householdId, actorUserId, entry);
    }
    return entry;
  }

  async create(
    householdId: string,
    draft: FoodLogEntryDraft,
  ): Promise<FoodLogEntryRecord> {
    await this.requireMember(householdId, draft.userId);
    await this.assertCanWriteSubject(
      householdId,
      draft.createdById,
      draft.userId,
    );
    const prepared = await this.prepareWrite(
      householdId,
      draft,
      draft.createdById,
    );
    const created = await this.entries.create(
      householdId,
      prepared.draft,
      prepared.snapshot,
    );
    await recordChange(this.audit, {
      actorUserId: draft.createdById,
      action: 'CREATED',
      resourceType: 'food-log-entry',
      resourceId: created.id,
      moduleId: 'food-log',
      householdId,
      ownerUserId: created.userId,
    });
    return created;
  }

  async update(
    householdId: string,
    id: string,
    update: FoodLogEntryUpdate,
    updatedById: string,
  ): Promise<FoodLogEntryRecord> {
    const existing = await this.get(householdId, id, updatedById);
    await this.assertVisible(
      householdId,
      updatedById,
      existing,
      'food_log:write',
    );
    const next: FoodLogEntryDraft = {
      userId: update.userId ?? existing.userId,
      eatenAt: update.eatenAt ?? existing.eatenAt,
      recipeId:
        update.recipeId === undefined ? existing.recipeId : update.recipeId,
      foodId: update.foodId === undefined ? existing.foodId : update.foodId,
      title: update.title === undefined ? existing.title : update.title,
      servings:
        update.servings === undefined ? existing.servings : update.servings,
      quantity:
        update.quantity === undefined ? existing.quantity : update.quantity,
      unit: update.unit === undefined ? existing.unit : update.unit,
      note: update.note === undefined ? existing.note : update.note,
      createdById: updatedById,
    };
    if (next.recipeId !== null && next.servings === null) {
      next.servings = '1';
    }
    assertFoodLogContent(next.recipeId, next.foodId, next.title);
    assertFoodMeasure(next.foodId, next.quantity, next.unit);
    await this.requireMember(householdId, next.userId);
    await this.assertCanWriteSubject(householdId, updatedById, next.userId);
    const prepared = await this.prepareWrite(householdId, next, updatedById);
    const saved = await this.entries.update(
      householdId,
      id,
      {
        ...update,
        userId: next.userId,
        recipeId: next.recipeId,
        foodId: next.foodId,
        servings: next.servings,
        quantity: next.quantity,
        unit: next.unit,
      },
      prepared.snapshot,
      prepared.draft.title,
      updatedById,
    );
    if (saved === null) {
      throw new FoodLogEntryNotFoundError();
    }
    if (saved.photoAssetId !== null && saved.userId !== existing.userId) {
      await this.files.setPersonalOwner(
        fileActor(householdId, updatedById),
        saved.photoAssetId,
        saved.userId,
      );
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'food-log-entry',
      resourceId: saved.id,
      moduleId: 'food-log',
      householdId,
      ownerUserId: saved.userId,
    });
    return saved;
  }

  async remove(
    householdId: string,
    id: string,
    actorUserId: string,
  ): Promise<void> {
    const actor = fileActor(householdId, actorUserId);
    const existing = await this.get(householdId, id, actorUserId);
    await this.assertVisible(
      householdId,
      actorUserId,
      existing,
      'food_log:write',
    );
    if (existing.photoAssetId !== null) {
      await this.deletePhotoAsset(
        actor,
        existing.photoAssetId,
        'The food log photo could not be removed',
      );
    }
    const removed = await this.entries.remove(householdId, id, actorUserId);
    if (!removed) {
      throw new FoodLogEntryNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: actorUserId,
      action: 'DELETED',
      resourceType: 'food-log-entry',
      resourceId: id,
      moduleId: 'food-log',
      householdId,
      ownerUserId: existing.userId,
    });
  }

  async totals(
    householdId: string,
    date: string,
    userId: string,
    actorUserId?: string,
  ): Promise<FoodLogTotalsResponse> {
    await this.requireMember(householdId, userId);
    if (actorUserId !== undefined) {
      await this.assertCanReadSubject(householdId, actorUserId, userId);
    }
    const stored = await this.entries.list(householdId, {
      userId,
      start: utcDayStart(date),
      end: utcDayEnd(date),
    });
    const entries =
      actorUserId === undefined
        ? stored
        : await this.visibleEntries(householdId, actorUserId, stored);
    return aggregateFoodLogTotals(
      date,
      userId,
      entries.map((entry) => ({
        id: entry.id,
        title: entry.title,
        nutrition: entry.nutritionSnapshot,
      })),
    );
  }

  async changeSensitivity(
    householdId: string,
    id: string,
    actorUserId: string,
    next: unknown,
  ): Promise<FoodLogEntryRecord> {
    const existing = await this.get(householdId, id, actorUserId);
    await this.assertVisible(
      householdId,
      actorUserId,
      existing,
      'food_log:write',
    );
    const sensitivity =
      this.sensitivity === undefined
        ? existing.sensitivity
        : this.sensitivity.forChange('food-log', existing.sensitivity, next);
    const saved = await this.entries.setSensitivity(
      householdId,
      id,
      sensitivity,
      actorUserId,
    );
    if (saved === null) {
      throw new FoodLogEntryNotFoundError();
    }
    if (saved.photoAssetId !== null) {
      await this.files.bindOwner(
        fileActor(householdId, actorUserId),
        saved.photoAssetId,
        {
          ownerModuleId: 'food-log',
          ownerResourceType: FOOD_LOG_ENTRY_RESOURCE,
          ownerResourceId: saved.id,
          sensitivity: saved.sensitivity,
        },
      );
    }
    await recordChange(this.audit, {
      actorUserId,
      action: 'UPDATED',
      resourceType: 'food-log-entry',
      resourceId: saved.id,
      moduleId: 'food-log',
      householdId,
      ownerUserId: saved.userId,
      sensitivity: saved.sensitivity,
    });
    return saved;
  }

  async attachPhoto(
    householdId: string,
    id: string,
    actorUserId: string,
    upload: { bytes: Buffer; declaredMime: string | null },
  ): Promise<FoodLogEntryRecord> {
    const actor = fileActor(householdId, actorUserId);
    const existing = await this.get(householdId, id, actorUserId);
    await this.assertVisible(
      householdId,
      actorUserId,
      existing,
      'food_log:write',
    );
    const created = await this.files.upload(actor, upload.bytes, {
      personal: true,
      ownerUserId: existing.userId,
      declaredMime: upload.declaredMime,
      owner: {
        ownerModuleId: 'food-log',
        ownerResourceType: FOOD_LOG_ENTRY_RESOURCE,
        ownerResourceId: existing.id,
        sensitivity: existing.sensitivity,
      },
    });
    const updated = await this.storeUploadedPhoto(
      actor,
      householdId,
      id,
      created.id,
    );
    const previous = existing.photoAssetId;
    if (previous !== null && previous !== created.id) {
      await this.deletePhotoAsset(
        actor,
        previous,
        'The food log photo was replaced, but the previous photo could not be removed',
      );
    }
    return updated;
  }

  async removePhoto(
    householdId: string,
    id: string,
    actorUserId: string,
  ): Promise<FoodLogEntryRecord> {
    const actor = fileActor(householdId, actorUserId);
    const existing = await this.get(householdId, id, actorUserId);
    await this.assertVisible(
      householdId,
      actorUserId,
      existing,
      'food_log:write',
    );
    const previous = existing.photoAssetId;
    if (previous === null) {
      throw new FoodLogPhotoNotFoundError();
    }
    await this.deletePhotoAsset(
      actor,
      previous,
      'The food log photo could not be removed',
    );
    const updated = await this.entries.setPhoto(
      householdId,
      id,
      null,
      actorUserId,
    );
    if (updated === null) {
      throw new FoodLogEntryNotFoundError();
    }
    return updated;
  }

  async readPhoto(
    actor: { userId: string; householdId: string },
    entry: FoodLogEntryRecord,
  ): Promise<FoodLogPhoto | null> {
    const photoId = entry.photoAssetId;
    if (photoId === null) {
      return null;
    }
    return this.loadPhoto(
      fileActor(actor.householdId, actor.userId),
      entry,
      photoId,
    );
  }

  async readPhotos(
    actor: { userId: string; householdId: string },
    entries: readonly FoodLogEntryRecord[],
  ): Promise<Map<string, FoodLogPhoto | null>> {
    const fileActorValue = fileActor(actor.householdId, actor.userId);
    const photos = new Map<string, FoodLogPhoto | null>();
    const loaded = new Map<string, FoodLogPhoto | null>();
    for (const entry of entries) {
      const photoId = entry.photoAssetId;
      if (photoId === null) {
        photos.set(entry.id, null);
        continue;
      }
      const cached = loaded.get(photoId);
      if (cached !== undefined) {
        photos.set(entry.id, cached);
        continue;
      }
      const photo = await this.loadPhoto(fileActorValue, entry, photoId);
      loaded.set(photoId, photo);
      photos.set(entry.id, photo);
    }
    return photos;
  }

  async recipeSummaries(
    householdId: string,
    entries: readonly FoodLogEntryRecord[],
    actorUserId?: string,
  ): Promise<Map<string, FoodLogRecipeSummary>> {
    const ids = [
      ...new Set(
        entries
          .map((entry) => entry.recipeId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const summaries = new Map<string, FoodLogRecipeSummary>();
    for (const id of ids) {
      try {
        const recipe = await this.recipes.get(
          { householdId, moduleId: RECIPES_MODULE_ID },
          id,
          actorUserId,
        );
        summaries.set(id, {
          id: recipe.id,
          title: recipe.title,
          servings: recipe.servings,
          moduleId: recipe.moduleId,
        });
      } catch (error: unknown) {
        if (error instanceof RecipeNotFoundError) {
          continue;
        }
        throw error;
      }
    }
    return summaries;
  }

  async foodSummaries(
    householdId: string,
    entries: readonly FoodLogEntryRecord[],
  ): Promise<Map<string, FoodLogFoodSummary>> {
    const ids = [
      ...new Set(
        entries
          .map((entry) => entry.foodId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const summaries = new Map<string, FoodLogFoodSummary>();
    for (const id of ids) {
      try {
        const food = await this.foods.get(householdId, id);
        summaries.set(id, { id: food.id, name: food.name });
      } catch (error: unknown) {
        if (error instanceof FoodNotFoundError) {
          continue;
        }
        throw error;
      }
    }
    return summaries;
  }

  private async prepareWrite(
    householdId: string,
    draft: FoodLogEntryDraft,
    actorUserId: string,
  ): Promise<{
    draft: FoodLogEntryDraft;
    snapshot: FoodLogEntryRecord['nutritionSnapshot'];
  }> {
    const recipe =
      draft.recipeId === null
        ? null
        : await this.requireRecipe(householdId, draft.recipeId, actorUserId);
    const food =
      draft.foodId === null
        ? null
        : await this.requireFood(householdId, draft.foodId);
    const title = draft.title ?? recipe?.title ?? food?.name ?? draft.title;
    const next = { ...draft, title };
    return {
      draft: next,
      snapshot: await this.computeSnapshot(householdId, next, recipe, food),
    };
  }

  private async computeSnapshot(
    householdId: string,
    draft: FoodLogEntryDraft,
    recipe: RecipeRecord | null,
    food: FoodRecord | null,
  ): Promise<FoodLogEntryRecord['nutritionSnapshot']> {
    if (recipe !== null) {
      const foods = await this.readRecipeFoods(householdId, recipe);
      return snapshotRecipeNutrition(recipe, foods, draft.servings ?? '1');
    }
    if (food !== null) {
      if (draft.quantity === null || draft.unit === null) {
        throw new FoodLogInputError(
          'A food log entry for a food needs a quantity and a unit.',
        );
      }
      return snapshotFoodNutrition(food, draft.quantity, draft.unit);
    }
    return snapshotFreeTextNutrition();
  }

  private async readRecipeFoods(
    householdId: string,
    recipe: RecipeRecord,
  ): Promise<FoodRecord[]> {
    const foods: FoodRecord[] = [];
    const seen = new Set<string>();
    for (const ingredient of recipe.ingredients) {
      const foodId = ingredient.foodId;
      if (foodId === null || seen.has(foodId)) {
        continue;
      }
      seen.add(foodId);
      try {
        foods.push(await this.foods.get(householdId, foodId));
      } catch (error: unknown) {
        if (error instanceof FoodNotFoundError) {
          continue;
        }
        throw error;
      }
    }
    return foods;
  }

  private async requireMember(
    householdId: string,
    userId: string,
  ): Promise<void> {
    const membership = await this.households.findMembership(
      userId,
      householdId,
    );
    if (membership === null) {
      throw new FoodLogInputError(FOOD_LOG_USER_NOT_MEMBER);
    }
  }

  async visibleRecipeIds(
    householdId: string,
    actorUserId: string,
    entries: readonly FoodLogEntryRecord[],
  ): Promise<Set<string>> {
    const ids = new Set<string>();
    for (const entry of entries) {
      if (entry.recipeId === null) {
        continue;
      }
      try {
        await this.recipes.get(
          { householdId, moduleId: RECIPES_MODULE_ID },
          entry.recipeId,
          actorUserId,
        );
        ids.add(entry.recipeId);
      } catch (error: unknown) {
        if (error instanceof RecipeNotFoundError) {
          continue;
        }
        throw error;
      }
    }
    return ids;
  }

  async visibleFoodIds(
    householdId: string,
    entries: readonly FoodLogEntryRecord[],
  ): Promise<Set<string>> {
    const ids = new Set<string>();
    for (const entry of entries) {
      if (entry.foodId === null) {
        continue;
      }
      try {
        await this.foods.get(householdId, entry.foodId);
        ids.add(entry.foodId);
      } catch (error: unknown) {
        if (error instanceof FoodNotFoundError) {
          continue;
        }
        throw error;
      }
    }
    return ids;
  }

  private async visibleEntries(
    householdId: string,
    actorUserId: string,
    entries: readonly FoodLogEntryRecord[],
  ): Promise<FoodLogEntryRecord[]> {
    if (this.authorization === undefined) {
      return [...entries];
    }
    return filterFoodLogRecords(this.authorization, {
      userId: actorUserId,
      householdId,
      permission: 'food_log:read',
      records: entries,
    });
  }

  private async assertVisible(
    householdId: string,
    actorUserId: string,
    entry: FoodLogEntryRecord,
    permission: 'food_log:read' | 'food_log:write',
  ): Promise<void> {
    if (this.authorization === undefined) {
      return;
    }
    try {
      await assertCanAccessRecord(this.authorization, {
        userId: actorUserId,
        householdId,
        moduleId: 'food-log',
        permission,
        resourceType: FOOD_LOG_ENTRY_RESOURCE,
        resourceId: entry.id,
        ownership: foodLogRecordOwnership(entry),
      });
    } catch (error: unknown) {
      if (error instanceof RecordHiddenError) {
        throw new FoodLogEntryNotFoundError();
      }
      throw error;
    }
  }

  private async assertCanReadSubject(
    householdId: string,
    actorUserId: string,
    subjectUserId: string,
  ): Promise<void> {
    if (this.authorization === undefined || actorUserId === subjectUserId) {
      return;
    }
    const decision = await this.authorization.authorize(
      {
        userId: actorUserId,
        householdId,
        moduleId: 'food-log',
        permission: 'food_log:read',
        ownership: { scope: 'PERSONAL', ownerUserId: subjectUserId },
      },
      { activeHouseholdId: householdId },
    );
    if (!decision.allowed) {
      throw new FoodLogEntryNotFoundError();
    }
  }

  private async assertCanWriteSubject(
    householdId: string,
    actorUserId: string,
    subjectUserId: string,
  ): Promise<void> {
    if (this.authorization === undefined || actorUserId === subjectUserId) {
      return;
    }
    const decision = await this.authorization.authorize(
      {
        userId: actorUserId,
        householdId,
        moduleId: 'food-log',
        permission: 'food_log:write',
        ownership: { scope: 'PERSONAL', ownerUserId: subjectUserId },
      },
      { activeHouseholdId: householdId },
    );
    if (!decision.allowed) {
      throw new FoodLogEntryNotFoundError();
    }
  }

  private async requireRecipe(
    householdId: string,
    recipeId: string,
    actorUserId: string,
  ): Promise<RecipeRecord> {
    try {
      return await this.recipes.get(
        { householdId, moduleId: RECIPES_MODULE_ID },
        recipeId,
        actorUserId,
      );
    } catch (error: unknown) {
      if (error instanceof RecipeNotFoundError) {
        throw new FoodLogInputError('Recipe was not found.');
      }
      throw error;
    }
  }

  private async requireFood(
    householdId: string,
    foodId: string,
  ): Promise<FoodRecord> {
    try {
      return await this.foods.get(householdId, foodId);
    } catch (error: unknown) {
      if (error instanceof FoodNotFoundError) {
        throw new FoodLogInputError('Food was not found.');
      }
      throw error;
    }
  }

  private async loadPhoto(
    actor: FileActor,
    entry: FoodLogEntryRecord,
    photoId: string,
  ): Promise<FoodLogPhoto | null> {
    try {
      return toFoodLogPhoto(await this.files.get(actor, photoId));
    } catch (error: unknown) {
      if (
        error instanceof FileAssetNotFoundError ||
        error instanceof AuthorizationDeniedError
      ) {
        if (actor.userId !== entry.userId) {
          return null;
        }
        throw new FoodLogPhotoMissingError(entry.id);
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
      await this.files.deleteManaged(actor, photoId);
    } catch (error: unknown) {
      if (error instanceof FileAssetNotFoundError) {
        return;
      }
      const detail = error instanceof Error ? error.message : 'Cleanup failed.';
      throw new FoodLogPhotoCleanupError(`${failure}: ${detail}`, {
        cause: error,
      });
    }
  }

  private async recordPersonalRead(
    householdId: string,
    actorUserId: string,
    entry: FoodLogEntryRecord,
  ): Promise<void> {
    await auditRecorder(this.audit).recordRead({
      actor: userActor(actorUserId),
      resourceType: 'food-log-entry',
      resourceId: entry.id,
      moduleId: 'food-log',
      householdId,
      ownerUserId: entry.userId,
      readKind: entry.sensitivity === 'SENSITIVE' ? 'sensitive' : 'personal',
      sensitivity: entry.sensitivity,
    });
  }

  private async storeUploadedPhoto(
    actor: FileActor,
    householdId: string,
    entryId: string,
    photoId: string,
  ): Promise<FoodLogEntryRecord> {
    try {
      const updated = await this.entries.setPhoto(
        householdId,
        entryId,
        photoId,
        actor.userId,
      );
      if (updated === null) {
        throw new FoodLogEntryNotFoundError();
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
      await this.files.deleteManaged(actor, photoId);
    } catch (cleanup: unknown) {
      const reason =
        error instanceof Error ? error.message : 'Photo upload failed.';
      const extra =
        cleanup instanceof Error ? cleanup.message : 'Cleanup failed.';
      throw new FoodLogPhotoCleanupError(
        `${reason} The new photo could not be removed: ${extra}`,
        { cause: cleanup },
      );
    }
    throw error;
  }
}

function fileActor(householdId: string, userId: string): FileActor {
  const actorId = userId.trim();
  if (actorId === '') {
    throw new Error('Food log actor id is empty.');
  }
  return { userId: actorId, householdId };
}
