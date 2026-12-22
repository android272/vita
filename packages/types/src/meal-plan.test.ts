import { describe, expect, it } from 'vitest';
import type {
  CopyMealPlanWeekResponse,
  MealPlanEntryResponse,
  MealPlanRangeResponse,
} from './meal-plan.js';

describe('meal plan responses', () => {
  it('types a recipe-linked entry and a free-text entry', () => {
    const linked: MealPlanEntryResponse = {
      id: 'entry-1',
      householdId: 'home',
      date: '2026-03-02',
      slotId: 'dinner',
      recipeId: 'recipe-1',
      recipe: {
        id: 'recipe-1',
        title: 'Soup',
        servings: '4',
        moduleId: 'recipes',
      },
      title: null,
      servings: '2',
      note: null,
      createdById: 'member',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };
    const freeText: MealPlanEntryResponse = {
      ...linked,
      id: 'entry-2',
      recipeId: null,
      recipe: null,
      title: 'Leftovers',
    };

    expect(linked.recipe?.moduleId).toBe('recipes');
    expect(freeText.recipe).toBeNull();
    expect(freeText.title).toBe('Leftovers');
  });

  it('types a week copy as the inserted entries only', () => {
    const range: MealPlanRangeResponse = {
      start: '2026-03-02',
      end: '2026-03-08',
      slots: [],
      entries: [],
    };
    const copied: CopyMealPlanWeekResponse = {
      sourceWeekStart: '2026-03-02',
      targetWeekStart: '2026-03-09',
      copied: [],
    };

    expect(range.entries).toEqual([]);
    expect(copied.copied).toEqual([]);
  });
});
