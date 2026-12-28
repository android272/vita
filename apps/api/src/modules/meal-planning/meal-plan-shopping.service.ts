import { Injectable } from '@nestjs/common';
import {
  generateShoppingList,
  InvalidShoppingListGenerationError,
  type ShoppingGenerationMeal,
  type ShoppingGenerationPantryStock,
} from '@vita/core';
import { FoodNotFoundError } from '../../catalog/food.repository.js';
import { FoodService } from '../../catalog/food.service.js';
import { PantryService } from '../pantry/pantry.service.js';
import { RecipeNotFoundError } from '../recipes/recipe.error.js';
import { RECIPES_MODULE_ID } from '../recipes/recipe.js';
import { flattenExpandedIngredients } from '../recipes/recipe-sub-recipe.js';
import { RecipeService } from '../recipes/recipe.service.js';
import { shoppingNameKey } from '../shopping/shopping.js';
import type { ShoppingItemRecord } from '../shopping/shopping.js';
import { ShoppingService } from '../shopping/shopping.service.js';
import { MealPlanInputError } from './meal-plan.error.js';
import { MealPlanService } from './meal-plan.service.js';

export interface MealPlanShoppingGeneration {
  listId: string;
  start: string;
  end: string;
  subtractPantry: boolean;
  created: boolean;
  items: ShoppingItemRecord[];
}

/**
 * Builds shopping lines from a meal plan date range.
 * Meal planning never writes shopping tables. Recipes, pantry stock, catalog
 * foods, and shopping items are read and written through their owning services.
 */
@Injectable()
export class MealPlanShoppingService {
  constructor(
    private readonly plans: MealPlanService,
    private readonly recipes: RecipeService,
    private readonly pantry: PantryService,
    private readonly shopping: ShoppingService,
    private readonly foods: FoodService,
  ) {}

  async generate(
    householdId: string,
    userId: string,
    input: {
      listId: string;
      start: string;
      end: string;
      subtractPantry: boolean;
    },
  ): Promise<MealPlanShoppingGeneration> {
    const existing = await this.shopping.listVisibleGeneratedForRange(
      householdId,
      input.listId,
      userId,
      input.start,
      input.end,
    );
    if (existing.length > 0) {
      return {
        listId: input.listId,
        start: input.start,
        end: input.end,
        subtractPantry: input.subtractPantry,
        created: false,
        items: existing,
      };
    }

    const range = await this.plans.listRange(
      householdId,
      input.start,
      input.end,
      userId,
    );
    const meals = await this.mealsFromEntries(
      householdId,
      userId,
      range.entries,
    );
    const pantry = input.subtractPantry
      ? await this.pantryStock(householdId, userId)
      : [];
    let lines;
    try {
      lines = generateShoppingList({
        meals,
        pantry,
        subtractPantry: input.subtractPantry,
      });
    } catch (error: unknown) {
      if (error instanceof InvalidShoppingListGenerationError) {
        throw new MealPlanInputError(error.message);
      }
      throw error;
    }

    const drafts: Array<{
      foodId: string | null;
      name: string;
      nameKey: string;
      quantity: string;
      unit: string;
      category: string | null;
    }> = [];
    for (const line of lines) {
      drafts.push({
        foodId: line.foodId,
        name: line.name,
        nameKey: shoppingNameKey(line.name),
        quantity: line.quantity,
        unit: line.unit,
        category: await this.categoryFor(
          householdId,
          line.foodId,
          line.category,
        ),
      });
    }

    const written = await this.shopping.addGeneratedMealPlanItems(
      householdId,
      userId,
      input.listId,
      input.start,
      input.end,
      drafts,
    );
    return {
      listId: input.listId,
      start: input.start,
      end: input.end,
      subtractPantry: input.subtractPantry,
      created: written.created,
      items: written.items,
    };
  }

  private async mealsFromEntries(
    householdId: string,
    userId: string,
    entries: readonly { recipeId: string | null; servings: string }[],
  ): Promise<ShoppingGenerationMeal[]> {
    const meals: ShoppingGenerationMeal[] = [];
    for (const entry of entries) {
      if (entry.recipeId === null) {
        continue;
      }
      try {
        const recipe = await this.recipes.get(
          { householdId, moduleId: RECIPES_MODULE_ID },
          entry.recipeId,
          userId,
        );
        meals.push({
          recipeServings: recipe.servings,
          plannedServings: entry.servings,
          ingredients: flattenExpandedIngredients(recipe.ingredients).map(
            (ingredient) => ({
              foodId: ingredient.foodId,
              name: ingredient.name,
              quantity: ingredient.quantity,
              unit: ingredient.unit,
            }),
          ),
        });
      } catch (error: unknown) {
        if (error instanceof RecipeNotFoundError) {
          continue;
        }
        throw error;
      }
    }
    return meals;
  }

  private async pantryStock(
    householdId: string,
    userId: string,
  ): Promise<ShoppingGenerationPantryStock[]> {
    const listed = await this.pantry.listItems(
      householdId,
      {
        category: { kind: 'all' },
        locationId: null,
        expiringWithinDays: null,
        lowStock: false,
      },
      new Date(),
      userId,
    );
    return listed.items.map((item) => ({
      foodId: item.foodId,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
    }));
  }

  private async categoryFor(
    householdId: string,
    foodId: string | null,
    fallback: string | null,
  ): Promise<string | null> {
    if (foodId === null) {
      return fallback;
    }
    try {
      const food = await this.foods.get(householdId, foodId);
      return food.category ?? fallback;
    } catch (error: unknown) {
      if (error instanceof FoodNotFoundError) {
        return fallback;
      }
      throw error;
    }
  }
}
