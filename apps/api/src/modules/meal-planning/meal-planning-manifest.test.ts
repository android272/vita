import { describe, expect, it } from 'vitest';
import { mealPlanningManifest } from './meal-planning-manifest.js';

describe('meal planning manifest', () => {
  it('registers the kitchen meal plan through manifest v2', () => {
    const manifest = mealPlanningManifest();

    expect(manifest.id).toBe('meal-planning');
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.permissions).toEqual(['meal_plan:read', 'meal_plan:write']);
    expect(manifest.icon).toBe('calendar');
    expect(manifest.categories).toEqual(['kitchen']);
    expect(manifest.routes.map((route) => route.path)).toEqual(['/meal-plan']);
    expect(manifest.routes.map((route) => route.permission)).toEqual([
      'meal_plan:read',
    ]);
    expect(manifest.commands).toEqual([]);
    expect(manifest.widgets).toEqual([]);
    expect(manifest.searchProviders.map((provider) => provider.id)).toEqual([
      'meal-planning.entries',
    ]);
    expect(manifest.settings).toEqual([]);
    expect(manifest.events).toEqual({ publishes: [], subscribes: [] });
  });
});
