import { describe, expect, it } from 'vitest';
import { foodLogManifest } from './food-log-manifest.js';

describe('food log manifest', () => {
  it('registers the household food log through manifest v2', () => {
    const manifest = foodLogManifest();

    expect(manifest.id).toBe('food-log');
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.permissions).toEqual(['food_log:read', 'food_log:write']);
    expect(manifest.icon).toBe('utensils');
    expect(manifest.categories).toEqual(['kitchen']);
    expect(manifest.routes.map((route) => route.path)).toEqual([
      '/food-log',
      '/food-log/:id',
    ]);
    expect(manifest.routes.map((route) => route.permission)).toEqual([
      'food_log:read',
      'food_log:read',
    ]);
    expect(manifest.commands).toEqual([]);
    expect(manifest.widgets.map((widget) => widget.id)).toEqual([
      'food-log.recent',
    ]);
    expect(manifest.searchProviders.map((provider) => provider.id)).toEqual([
      'food-log.entries',
    ]);
    expect(manifest.settings).toEqual([]);
    expect(manifest.events).toEqual({ publishes: [], subscribes: [] });
  });
});
