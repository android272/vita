import { Inject, Injectable, Optional, forwardRef } from '@nestjs/common';
import type { RecipeCookMode, RecipeCookResponse } from '@vita/types';
import { FoodLogService } from '../food-log/food-log.service.js';
import { PantryService } from '../pantry/pantry.service.js';
import type { RecipeDeductionRequest } from '../pantry/pantry-recipe-deduction.js';
import { RecipeInputError } from './recipe.error.js';
import type { RecipeRecord, RecipeScopeInput } from './recipe.js';
import { flattenExpandedIngredients } from './recipe-sub-recipe.js';
import { RecipeService } from './recipe.service.js';

export interface RecipeCookActor {
  userId: string;
  householdId: string;
}

export interface RecipeCookCommand {
  servings: string;
  mode: RecipeCookMode;
  createFoodLog: boolean;
}

/**
 * Kitchen cook orchestration.
 * Recipe reads stay on RecipeService. Stock changes go through PantryService
 * with the recipe `moduleId`. An optional Food Log row is a Personal entry
 * for the acting user, created through FoodLogService.
 */
@Injectable()
export class RecipeCookService {
  constructor(
    private readonly recipes: RecipeService,
    private readonly pantry: PantryService,
    @Optional()
    @Inject(forwardRef(() => FoodLogService))
    private readonly foodLog?: FoodLogService,
  ) {}

  async cook(
    scope: RecipeScopeInput,
    recipeId: string,
    command: RecipeCookCommand,
    actor: RecipeCookActor,
  ): Promise<RecipeCookResponse> {
    const recipe = await this.recipes.get(scope, recipeId, actor.userId);
    const request = deductionRequest(recipe, command.servings);
    if (command.mode === 'preview') {
      if (command.createFoodLog) {
        throw new RecipeInputError(
          'A Food Log entry is created only when cooking is applied.',
        );
      }
      const plan = await this.pantry.previewRecipeDeduction(
        actor.householdId,
        request,
        actor.userId,
      );
      return toCookResponse(recipe, command, plan, false, null);
    }

    const plan = await this.pantry.applyRecipeDeduction(
      actor.householdId,
      request,
      actor.userId,
    );
    await this.recipes.recordCooked(scope, recipeId, actor.userId);
    const foodLogEntry = command.createFoodLog
      ? await this.createPersonalLog(recipe, command.servings, actor)
      : null;
    return toCookResponse(recipe, command, plan, true, foodLogEntry);
  }

  private async createPersonalLog(
    recipe: RecipeRecord,
    servings: string,
    actor: RecipeCookActor,
  ): Promise<RecipeCookResponse['foodLogEntry']> {
    if (this.foodLog === undefined) {
      throw new Error('Food Log service is not available.');
    }
    const created = await this.foodLog.create(actor.householdId, {
      userId: actor.userId,
      eatenAt: new Date(),
      recipeId: recipe.id,
      foodId: null,
      title: null,
      servings,
      quantity: null,
      unit: null,
      note: null,
      createdById: actor.userId,
    });
    return {
      id: created.id,
      userId: created.userId,
      recipeId: created.recipeId,
      servings: created.servings,
      title: created.title,
    };
  }
}

function deductionRequest(
  recipe: RecipeRecord,
  servings: string,
): RecipeDeductionRequest {
  return {
    moduleId: recipe.moduleId,
    servings,
    recipeServings: recipe.servings,
    ingredients: flattenExpandedIngredients(recipe.ingredients).map(
      (ingredient) => ({
        ingredientId: ingredient.id,
        name: ingredient.name,
        foodId: ingredient.foodId,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
      }),
    ),
  };
}

function toCookResponse(
  recipe: RecipeRecord,
  command: RecipeCookCommand,
  plan: {
    deductions: RecipeCookResponse['deductions'];
    issues: RecipeCookResponse['issues'];
  },
  applied: boolean,
  foodLogEntry: RecipeCookResponse['foodLogEntry'],
): RecipeCookResponse {
  return {
    recipeId: recipe.id,
    moduleId: recipe.moduleId,
    servings: command.servings,
    storedServings: recipe.servings,
    mode: command.mode,
    applied,
    deductions: plan.deductions,
    issues: plan.issues,
    foodLogEntry,
  };
}
