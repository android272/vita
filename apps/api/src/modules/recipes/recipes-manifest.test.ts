import { describe, expect, it } from 'vitest';
import { recipesManifest } from './recipes-manifest.js';

describe('recipes manifest', () => {
  it('registers the kitchen cookbook through manifest v2', () => {
    const manifest = recipesManifest();

    expect(manifest.id).toBe('recipes');
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.permissions).toEqual(['recipes:read', 'recipes:write']);
    expect(manifest.icon).toBe('book-open');
    expect(manifest.categories).toEqual(['kitchen']);
    expect(manifest.routes.map((route) => route.path)).toEqual([
      '/recipes',
      '/recipes/new',
      '/recipes/:id',
      '/recipes/:id/edit',
    ]);
    expect(manifest.routes.map((route) => route.permission)).toEqual([
      'recipes:read',
      'recipes:write',
      'recipes:read',
      'recipes:write',
    ]);
    expect(manifest.commands).toEqual([]);
    expect(manifest.defaultSensitivity).toBe('STANDARD');
    expect(manifest.mandatorySensitivity).toBe('STANDARD');
    expect(manifest.widgets.map((widget) => widget.id)).toEqual([
      'recipes.recent',
    ]);
    expect(manifest.searchProviders.map((provider) => provider.id)).toEqual([
      'recipes.recipes',
    ]);
    expect(manifest.settings).toEqual([]);
    expect(manifest.events).toEqual({ publishes: [], subscribes: [] });
  });
});
