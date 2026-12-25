import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service.js';
import { recordChange } from '../../audit/record-change.js';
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

  async listRange(
    householdId: string,
    start: string,
    end: string,
  ): Promise<{
    slots: MealSlotRecord[];
    entries: MealPlanEntryRecord[];
  }> {
    await this.plans.ensureDefaultSlots(householdId);
    const [slots, entries] = await Promise.all([
      this.plans.listSlots(householdId),
      this.plans.listEntries(householdId, start, end),
    ]);
    return { slots, entries };
  }

  async createEntry(
    householdId: string,
    draft: MealPlanEntryDraft,
    createdById: string,
  ): Promise<MealPlanEntryRecord> {
    await this.plans.ensureDefaultSlots(householdId);
    await this.requireSlot(householdId, draft.slotId);
    await this.requireRecipe(householdId, draft.recipeId);
    const created = await this.plans.createEntry(
      householdId,
      draft,
      createdById,
    );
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
    const recipeId =
      update.recipeId === undefined ? existing.recipeId : update.recipeId;
    const title = update.title === undefined ? existing.title : update.title;
    assertMealContent(recipeId, title);
    if (update.slotId !== undefined) {
      await this.requireSlot(householdId, update.slotId);
    }
    if (update.recipeId !== undefined && update.recipeId !== null) {
      await this.requireRecipe(householdId, update.recipeId);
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
    const source = await this.plans.listEntries(
      householdId,
      sourceWeekStart,
      weekEnd(sourceWeekStart),
    );
    const copies = copyWeekPlan(source, sourceWeekStart, targetWeekStart);
    const created = await this.plans.createEntries(
      householdId,
      copies,
      createdById,
    );
    for (const entry of created) {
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

  private async requireRecipe(
    householdId: string,
    recipeId: string | null,
  ): Promise<void> {
    if (recipeId === null) {
      return;
    }
    try {
      await this.recipes.get(
        { householdId, moduleId: RECIPES_MODULE_ID },
        recipeId,
      );
    } catch (error: unknown) {
      if (error instanceof RecipeNotFoundError) {
        throw new MealPlanInputError('Recipe was not found.');
      }
      throw error;
    }
  }
}
