import type { FoodLogEntryRecord } from './food-log.js';

export const FOOD_LOG_REDACTED_TITLE = 'Logged item';

/**
 * Title snapshots copied from a recipe or food must not reveal a private
 * record to a viewer who cannot see that record.
 */
export function redactFoodLogSnapshot(
  entry: FoodLogEntryRecord,
  input: {
    recipeVisible: boolean;
    foodVisible: boolean;
  },
): FoodLogEntryRecord {
  const hideRecipe = entry.recipeId !== null && !input.recipeVisible;
  const hideFood = entry.foodId !== null && !input.foodVisible;
  if (!hideRecipe && !hideFood) {
    return entry;
  }
  return {
    ...entry,
    title: FOOD_LOG_REDACTED_TITLE,
    recipeId: hideRecipe ? null : entry.recipeId,
    foodId: hideFood ? null : entry.foodId,
  };
}
