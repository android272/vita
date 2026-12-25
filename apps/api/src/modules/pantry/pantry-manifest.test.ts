import { describe, expect, it } from 'vitest';
import { pantryManifest } from './pantry-manifest.js';

describe('pantry manifest', () => {
  it('registers pantry through manifest v2', () => {
    const manifest = pantryManifest();

    expect(manifest.id).toBe('pantry');
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.permissions).toEqual(['pantry:read', 'pantry:write']);
    expect(manifest.icon).toBe('archive');
    expect(manifest.categories).toEqual(['kitchen']);
    expect(manifest.routes.map((route) => route.path)).toEqual([
      '/pantry',
      '/pantry/items/:id',
    ]);
    expect(manifest.routes.map((route) => route.permission)).toEqual([
      'pantry:read',
      'pantry:read',
    ]);
    expect(manifest.commands).toEqual([]);
    expect(manifest.widgets).toEqual([]);
    expect(manifest.searchProviders.map((provider) => provider.id)).toEqual([
      'pantry.items',
    ]);
    expect(manifest.settings).toEqual([]);
    expect(manifest.events.publishes).toEqual([]);
    expect(manifest.events.subscribes.map((event) => event.name)).toEqual([
      'shopping.item.purchased',
      'shopping.item.unpurchased',
    ]);
  });
});
