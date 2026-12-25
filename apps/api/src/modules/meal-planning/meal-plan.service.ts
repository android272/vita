import { Injectable, Optional } from '@nestjs/common';
import type { HouseholdRecordVisibility } from '@vita/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { recordChange } from '../../audit/record-change.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import {
  MEAL_PLAN_ENTRY_RESOURCE,
  RecordHiddenError,
  assertCanAccessRecord,
  filterHouseholdRecords,
  householdRecordOwnership,
} from '../../authorization/kitchen-record-access.js';
import { PrivacyControllerService } from '../../authorization/privacy-controller.service.js';
import type { MealPlanRecipeSummary } from '@vita/types';
import { RecipeNotFoundError } from '../recipes/recipe.error.js';
import { RECIPES_MODULE_ID } from '../recipes/recipe.js';
import { RecipeService } from '../recipes/recipe.service.js';
import { copyWeekPlan, weekEnd } from './meal-plan-dates.js';
import {
  MealPlanEntryNotFoundError,
  MealPlanInputError,
  MealSlotNotFoundError,
} from './meal-plan.error.js';
import { assertMealContent } from './meal-plan-validation.js';
import type {
  MealPlanEntryDraft,
  MealPlanEntryMove,
  MealPlanEntryRecord,
  MealPlanEntryUpdate,
  MealSlotDraft,
  MealSlotRecord,
  MealSlotUpdate,
} from './meal-plan.js';
import { MealPlanRepository } from './meal-plan.repository.js';

/**
 * Household meal plan.
 * Linked recipes are read through RecipeService with moduleId `recipes`.
 * This service does not query the Recipe table.
 * `copyWeek` appends. It does not change entries already in the target week.
 */
@Injectable()
export class MealPlanService {
  constructor(
    private readonly plans: MealPlanRepository,
    private readonly recipes: RecipeService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly authorization?: AuthorizationService,
    @Optional() private readonly privacy?: PrivacyControllerService,
  ) {}

  async listSlots(householdId: string): Promise<MealSlotRecord[]> {
    await this.plans.ensureDefaultSlots(householdId);
    return this.plans.listSlots(householdId);
  }

  async createSlot(
    householdId: string,
    draft: MealSlotDraft,
    createdById: string,
  ): Promise<MealSlotRecord> {
    await this.plans.ensureDefaultSlots(householdId);
    const created = await this.plans.createSlot(
      householdId,
      draft,
      createdById,
    );
    await recordChange(this.audit, {
      actorUserId: createdById,
      action: 'CREATED',
      resourceType: 'meal-slot',
      resourceId: created.id,
      moduleId: 'meal-planning',
      householdId,
    });
    return created;
  }

  async updateSlot(
    householdId: string,
    id: string,
    update: MealSlotUpdate,
    updatedById: string,
  ): Promise<MealSlotRecord> {
    await this.plans.ensureDefaultSlots(householdId);
    const slot = await this.plans.updateSlot(
      householdId,
      id,
      update,
      updatedById,
    );
    if (slot === null) {
      throw new MealSlotNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'meal-slot',
      resourceId: slot.id,
      moduleId: 'meal-planning',
      householdId,
    });
    return slot;
  }

  async deleteSlot(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<void> {
    await this.plans.ensureDefaultSlots(householdId);
    const removed = await this.plans.deleteSlot(householdId, id, updatedById);
    if (!removed) {
      throw new MealSlotNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'DELETED',
      resourceType: 'meal-slot',
      resourceId: id,
      moduleId: 'meal-planning',
      householdId,
    });
  }

  async listAllEntries(
    householdId: string,
    actorUserId?: string,
  ): Promise<MealPlanEntryRecord[]> {
    await this.plans.ensureDefaultSlots(householdId);
    const stored = await this.plans.listAllEntries(householdId);
    return this.visibleEntries(householdId, stored, actorUserId);
  }

  async listRange(
    householdId: string,
    start: string,
    end: string,
    actorUserId?: string,
  ): Promise<{
    slots: MealSlotRecord[];
    entries: MealPlanEntryRecord[];
  }> {
    await this.plans.ensureDefaultSlots(householdId);
    const [slots, stored] = await Promise.all([
      this.plans.listSlots(householdId),
      this.plans.listEntries(householdId, start, end),
    ]);
    const entries = await this.visibleEntries(householdId, stored, actorUserId);
    return { slots, entries };
  }

  async createEntry(
    householdId: string,
    draft: MealPlanEntryDraft,
    createdById: string,
  ): Promise<MealPlanEntryRecord> {
    await this.plans.ensureDefaultSlots(householdId);
    await this.requireSlot(householdId, draft.slotId);
    await this.requireRecipe(householdId, draft.recipeId, createdById);
    const created = await this.plans.createEntry(
      householdId,
      draft,
      createdById,
    );
    await this.privacy?.ensureController({
      householdId,
      moduleId: 'meal-planning',
      resourceType: MEAL_PLAN_ENTRY_RESOURCE,
      resourceId: created.id,
      createdById,
    });
    await recordChange(this.audit, {
      actorUserId: createdById,
      action: 'CREATED',
      resourceType: 'meal-plan-entry',
      resourceId: created.id,
      moduleId: 'meal-planning',
      householdId,
    });
    return created;
  }

  async updateEntry(
    householdId: string,
    id: string,
    update: MealPlanEntryUpdate,
    updatedById: string,
  ): Promise<MealPlanEntryRecord> {
    await this.plans.ensureDefaultSlots(householdId);
    const existing = await this.plans.findEntry(householdId, id);
    if (existing === null) {
      throw new MealPlanEntryNotFoundError();
    }
    await this.assertEntryVisible(householdId, existing, updatedById);
    const recipeId =
      update.recipeId === undefined ? existing.recipeId : update.recipeId;
    const title = update.title === undefined ? existing.title : update.title;
    assertMealContent(recipeId, title);
    if (update.slotId !== undefined) {
      await this.requireSlot(householdId, update.slotId);
    }
    if (update.recipeId !== undefined && update.recipeId !== null) {
      await this.requireRecipe(householdId, update.recipeId, updatedById);
    }
    const saved = await this.plans.updateEntry(
      householdId,
      id,
      update,
      updatedById,
    );
    if (saved === null) {
      throw new MealPlanEntryNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'meal-plan-entry',
      resourceId: saved.id,
      moduleId: 'meal-planning',
      householdId,
    });
    return saved;
  }

  async moveEntry(
    householdId: string,
    id: string,
    move: MealPlanEntryMove,
    updatedById: string,
  ): Promise<MealPlanEntryRecord> {
    const update: MealPlanEntryUpdate = {};
    if (move.date !== undefined) {
      update.date = move.date;
    }
    if (move.slotId !== undefined) {
      update.slotId = move.slotId;
    }
    return this.updateEntry(householdId, id, update, updatedById);
  }

  async deleteEntry(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<void> {
    const existing = await this.plans.findEntry(householdId, id);
    if (existing === null) {
      throw new MealPlanEntryNotFoundError();
    }
    await this.assertEntryVisible(householdId, existing, updatedById);
    const removed = await this.plans.deleteEntry(householdId, id, updatedById);
    if (!removed) {
      throw new MealPlanEntryNotFoundError();
    }
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'DELETED',
      resourceType: 'meal-plan-entry',
      resourceId: id,
      moduleId: 'meal-planning',
      householdId,
    });
  }

  /**
   * Copies active meals from the seven days starting at `sourceWeekStart`
   * onto the seven days starting at `targetWeekStart`.
   * Relative day offsets and slots are preserved.
   * Entries already in the target week stay. This method only inserts.
   */
  async copyWeek(
    householdId: string,
    sourceWeekStart: string,
    targetWeekStart: string,
    createdById: string,
  ): Promise<MealPlanEntryRecord[]> {
    await this.plans.ensureDefaultSlots(householdId);
    const stored = await this.plans.listEntries(
      householdId,
      sourceWeekStart,
      weekEnd(sourceWeekStart),
    );
    const source = await this.visibleEntries(householdId, stored, createdById);
    const copies = copyWeekPlan(source, sourceWeekStart, targetWeekStart);
    const created = await this.plans.createEntries(
      householdId,
      copies,
      createdById,
    );
    for (const entry of created) {
      await this.privacy?.ensureController({
        householdId,
        moduleId: 'meal-planning',
        resourceType: MEAL_PLAN_ENTRY_RESOURCE,
        resourceId: entry.id,
        createdById,
      });
      await recordChange(this.audit, {
        actorUserId: createdById,
        action: 'CREATED',
        resourceType: 'meal-plan-entry',
        resourceId: entry.id,
        moduleId: 'meal-planning',
        householdId,
      });
    }
    return created;
  }

  async recipeSummaries(
    householdId: string,
    entries: readonly MealPlanEntryRecord[],
    actorUserId?: string,
  ): Promise<Map<string, MealPlanRecipeSummary>> {
    const ids = [
      ...new Set(
        entries
          .map((entry) => entry.recipeId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const summaries = new Map<string, MealPlanRecipeSummary>();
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

  private async requireSlot(
    householdId: string,
    slotId: string,
  ): Promise<void> {
    const slot = await this.plans.findSlot(householdId, slotId);
    if (slot === null) {
      throw new MealSlotNotFoundError();
    }
  }

  async changeVisibility(
    householdId: string,
    id: string,
    actorUserId: string,
    householdRole: 'ADMIN' | 'MEMBER',
    visibility: HouseholdRecordVisibility,
    selectedUserIds: readonly string[] = [],
  ): Promise<MealPlanEntryRecord> {
    const existing = await this.plans.findEntry(householdId, id);
    if (existing === null) {
      throw new MealPlanEntryNotFoundError();
    }
    await this.assertEntryVisible(householdId, existing, actorUserId);
    const createdById =
      existing.privacyControllerUserId ?? existing.createdById;
    if (createdById === null || createdById.trim() === '') {
      throw new MealPlanEntryNotFoundError();
    }
    if (this.privacy === undefined) {
      throw new Error('Meal plan privacy controller is not available.');
    }
    await this.privacy.changeVisibility({
      actorUserId,
      householdId,
      householdRole,
      moduleId: 'meal-planning',
      resourceType: MEAL_PLAN_ENTRY_RESOURCE,
      resourceId: existing.id,
      createdById,
      visibility,
      selectedUserIds,
    });
    const saved = await this.plans.setEntryVisibility(
      householdId,
      id,
      visibility,
      actorUserId,
    );
    if (saved === null) {
      throw new MealPlanEntryNotFoundError();
    }
    return saved;
  }

  private async visibleEntries(
    householdId: string,
    entries: readonly MealPlanEntryRecord[],
    actorUserId?: string,
  ): Promise<MealPlanEntryRecord[]> {
    if (this.authorization === undefined || actorUserId === undefined) {
      return [...entries];
    }
    return filterHouseholdRecords(this.authorization, {
      userId: actorUserId,
      householdId,
      moduleId: 'meal-planning',
      permission: 'meal_plan:read',
      resourceType: MEAL_PLAN_ENTRY_RESOURCE,
      records: entries,
    });
  }

  private async assertEntryVisible(
    householdId: string,
    entry: MealPlanEntryRecord,
    actorUserId: string,
  ): Promise<void> {
    if (this.authorization === undefined) {
      return;
    }
    try {
      await assertCanAccessRecord(this.authorization, {
        userId: actorUserId,
        householdId,
        moduleId: 'meal-planning',
        permission: 'meal_plan:read',
        resourceType: MEAL_PLAN_ENTRY_RESOURCE,
        resourceId: entry.id,
        ownership: householdRecordOwnership(entry),
      });
    } catch (error: unknown) {
      if (error instanceof RecordHiddenError) {
        throw new MealPlanEntryNotFoundError();
      }
      throw error;
    }
  }

  private async requireRecipe(
    householdId: string,
    recipeId: string | null,
    actorUserId?: string,
  ): Promise<void> {
    if (recipeId === null) {
      return;
    }
    try {
      await this.recipes.get(
        { householdId, moduleId: RECIPES_MODULE_ID },
        recipeId,
        actorUserId,
      );
    } catch (error: unknown) {
      if (error instanceof RecipeNotFoundError) {
        throw new MealPlanInputError('Recipe was not found.');
      }
      throw error;
    }
  }
}
