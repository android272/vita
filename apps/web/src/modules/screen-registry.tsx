import type { ModuleSummary } from '@vita/core';
import { createElement, type ComponentType, type ReactElement } from 'react';
import { RecipesScreen } from './recipes/recipe-list';
import { SampleScreen } from './sample/sample-screen';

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
  recipes: RecipesScreen,
  sample: SampleScreen,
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
