import type {
  PantryDrawResponse,
  RecipeCookDeductionResponse,
  RecipeCookIssueResponse,
} from '@vita/types';
import {
  compareStockLinesByExpiry,
  planConsumption,
} from './pantry-consumption.js';
import { PantryQuantityError, PantryUnitError } from './pantry.error.js';
import {
  addDecimal,
  compareDecimal,
  convertQuantity,
  scaleQuantity,
  subtractDecimal,
} from './pantry-quantity.js';
import { stockLine, type PantryItemRecord } from './pantry.js';

export interface RecipeDeductionIngredient {
  ingredientId: string;
  name: string;
  foodId: string | null;
  quantity: string;
  unit: string;
}

export interface RecipeDeductionRequest {
  moduleId: string;
  servings: string;
  recipeServings: string;
  ingredients: readonly RecipeDeductionIngredient[];
}

export interface RecipeDeductionPlan {
  moduleId: string;
  servings: string;
  recipeServings: string;
  deductions: RecipeCookDeductionResponse[];
  issues: RecipeCookIssueResponse[];
  draws: PantryDrawResponse[];
}

/**
 * Plan recipe or formula stock deductions without writing.
 * `moduleId` identifies the calling book. Matching uses catalog `foodId`
 * on shared household inventory, not kitchen-only tables.
 * Draw order is earliest expiry, then a stable location and item tie-breaker.
 */
export function planRecipeDeduction(
  stock: readonly PantryItemRecord[],
  request: RecipeDeductionRequest,
): RecipeDeductionPlan {
  const moduleId = requireModuleId(request.moduleId);
  let remaining = stock.map((item) => ({ ...item }));
  const deductions: RecipeCookDeductionResponse[] = [];
  const issues: RecipeCookIssueResponse[] = [];
  const draws: PantryDrawResponse[] = [];

  for (const ingredient of request.ingredients) {
    const requestedQuantity = scaleQuantity(
      ingredient.quantity,
      request.servings,
      request.recipeServings,
    );
    if (ingredient.foodId === null) {
      issues.push(
        issue(
          'NO_FOOD_LINK',
          `${ingredient.name} has no Food link, so pantry stock cannot be matched.`,
          ingredient,
          requestedQuantity,
        ),
      );
      continue;
    }
    const matched = remaining.filter(
      (item) =>
        item.foodId === ingredient.foodId &&
        compareDecimal(item.quantity, '0') > 0,
    );
    if (matched.length === 0) {
      issues.push(
        issue(
          'NOT_IN_PANTRY',
          `${ingredient.name} is not in the pantry.`,
          ingredient,
          requestedQuantity,
        ),
      );
      continue;
    }
    const compatible = matched.filter((item) =>
      unitsCompatible(item.unit, ingredient.unit),
    );
    const incompatible = matched.filter(
      (item) => !unitsCompatible(item.unit, ingredient.unit),
    );
    if (compatible.length === 0) {
      issues.push(
        issue(
          'INCOMPATIBLE_UNITS',
          `${ingredient.name} is stored in units that cannot convert to ${ingredient.unit}.`,
          ingredient,
          requestedQuantity,
        ),
      );
      continue;
    }
    try {
      const planned = planConsumption(
        compatible.map(stockLine),
        { quantity: requestedQuantity, unit: ingredient.unit },
        compareStockLinesByExpiry,
      );
      deductions.push({
        ingredientId: ingredient.ingredientId,
        name: ingredient.name,
        foodId: ingredient.foodId,
        requestedQuantity,
        requestedUnit: ingredient.unit,
        drawn: planned,
      });
      draws.push(...planned);
      remaining = applyDraws(remaining, planned);
    } catch (error: unknown) {
      if (error instanceof PantryQuantityError) {
        issues.push(
          issue(
            incompatible.length > 0
              ? 'INCOMPATIBLE_UNITS'
              : 'INSUFFICIENT_STOCK',
            incompatible.length > 0
              ? `${ingredient.name} does not have enough compatible stock. Some matching rows use units that cannot convert to ${ingredient.unit}.`
              : `${ingredient.name} does not have enough pantry stock.`,
            ingredient,
            requestedQuantity,
          ),
        );
        continue;
      }
      if (error instanceof PantryUnitError) {
        issues.push(
          issue(
            'INCOMPATIBLE_UNITS',
            `${ingredient.name} is stored in units that cannot convert to ${ingredient.unit}.`,
            ingredient,
            requestedQuantity,
          ),
        );
        continue;
      }
      throw error;
    }
  }

  return {
    moduleId,
    servings: request.servings,
    recipeServings: request.recipeServings,
    deductions,
    issues,
    draws,
  };
}

function unitsCompatible(storedUnit: string, requestedUnit: string): boolean {
  try {
    convertQuantity('1', storedUnit, requestedUnit);
    return true;
  } catch (error: unknown) {
    if (error instanceof PantryUnitError) {
      return false;
    }
    throw error;
  }
}

function applyDraws(
  stock: readonly PantryItemRecord[],
  draws: readonly PantryDrawResponse[],
): PantryItemRecord[] {
  const taken = new Map<string, string>();
  for (const draw of draws) {
    const previous = taken.get(draw.itemId) ?? '0';
    taken.set(draw.itemId, addDecimal(previous, draw.quantity));
  }
  return stock.map((item) => {
    const quantity = taken.get(item.id);
    if (quantity === undefined) {
      return item;
    }
    return { ...item, quantity: subtractDecimal(item.quantity, quantity) };
  });
}

function issue(
  code: RecipeCookIssueResponse['code'],
  message: string,
  ingredient: RecipeDeductionIngredient,
  requestedQuantity: string,
): RecipeCookIssueResponse {
  return {
    code,
    message,
    ingredientId: ingredient.ingredientId,
    ingredientName: ingredient.name,
    foodId: ingredient.foodId,
    requestedQuantity,
    requestedUnit: ingredient.unit,
  };
}

function requireModuleId(moduleId: string): string {
  const trimmed = moduleId.trim();
  if (trimmed === '') {
    throw new Error('Recipe deduction moduleId is empty.');
  }
  return trimmed;
}
