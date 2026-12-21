import { Injectable } from '@nestjs/common';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import { FoodService } from '../../catalog/food.service.js';
import { RecipeInputError, RecipeNotFoundError } from './recipe.error.js';
import type {
  RecipeDraft,
  RecipeIngredientDraft,
  RecipeRecord,
  RecipeScopeInput,
  RecipeSearch,
  RecipeUpdate,
} from './recipe.js';
import { resolveRecipeScope } from './recipe-scope.js';
import { RecipeRepository } from './recipe.repository.js';
import {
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
  ) {}

  async search(
    scope: RecipeScopeInput,
    filter: RecipeSearch,
  ): Promise<RecipeRecord[]> {
    return this.recipes.search(resolveRecipeScope(scope), filter);
  }

  async get(scope: RecipeScopeInput, id: string): Promise<RecipeRecord> {
    const recipe = await this.recipes.find(resolveRecipeScope(scope), id);
    if (recipe === null) {
      throw new RecipeNotFoundError();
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
    return this.recipes.create(resolved, normalized, actorId);
  }

  async update(
    scope: RecipeScopeInput,
    id: string,
    update: RecipeUpdate,
  ): Promise<RecipeRecord> {
    const resolved = resolveRecipeScope(scope);
    const normalized = normalizeRecipeUpdate(update);
    if (normalized.ingredients !== undefined) {
      await this.requireReadableFoods(
        resolved.householdId,
        normalized.ingredients,
      );
    }
    const recipe = await this.recipes.update(resolved, id, normalized);
    if (recipe === null) {
      throw new RecipeNotFoundError();
    }
    return recipe;
  }

  async remove(scope: RecipeScopeInput, id: string): Promise<void> {
    const removed = await this.recipes.remove(resolveRecipeScope(scope), id);
    if (!removed) {
      throw new RecipeNotFoundError();
    }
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
