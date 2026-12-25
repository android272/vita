import type { ModuleSummary } from '@vita/core';
import { createElement, type ComponentType, type ReactElement } from 'react';
import { FoodLogScreen } from './food-log/food-log-screen';
import { MealPlanScreen } from './meal-plan/meal-plan-screen';
import { PantryScreen } from './pantry/pantry-screen';
import { RecipesScreen } from './recipes/recipe-list';
import { SampleScreen } from './sample/sample-screen';
import { ShoppingScreen } from './shopping/shopping-screen';

export interface ModuleScreenViewProps {
  module: ModuleSummary;
}

/**
 * Screens registered by modules. The shell asks for an element.
 * It does not branch on a module id of its own.
 */
const MODULE_SCREENS: Readonly<
  Record<string, ComponentType<ModuleScreenViewProps>>
> = {
  'food-log': FoodLogScreen,
  'meal-planning': MealPlanScreen,
  pantry: PantryScreen,
  recipes: RecipesScreen,
  sample: SampleScreen,
  shopping: ShoppingScreen,
};

export function moduleScreenElement(
  module: ModuleSummary,
): ReactElement | null {
  const screen = MODULE_SCREENS[module.id];
  if (screen === undefined) {
    return null;
  }
  return createElement(screen, { module });
}
