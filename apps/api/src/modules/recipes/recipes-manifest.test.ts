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
    expect(manifest.widgets).toEqual([]);
    expect(manifest.searchProviders).toEqual([]);
    expect(manifest.settings).toEqual([]);
    expect(manifest.events).toEqual({ publishes: [], subscribes: [] });
  });
});
