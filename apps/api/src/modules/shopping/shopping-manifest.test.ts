import { describe, expect, it } from 'vitest';
import { shoppingManifest } from './shopping-manifest.js';

describe('shopping manifest', () => {
  it('registers shopping through manifest v2', () => {
    const manifest = shoppingManifest();

    expect(manifest.id).toBe('shopping');
    expect(manifest.defaultEnabled).toBe(true);
    expect(manifest.permissions).toEqual(['shopping:read', 'shopping:write']);
    expect(manifest.icon).toBe('shopping-cart');
    expect(manifest.categories).toEqual(['kitchen']);
    expect(manifest.routes.map((route) => route.path)).toEqual([
      '/shopping',
      '/shopping/lists/:id',
    ]);
    expect(manifest.routes.map((route) => route.permission)).toEqual([
      'shopping:read',
      'shopping:read',
    ]);
    expect(manifest.commands).toEqual([]);
    expect(manifest.widgets).toEqual([]);
    expect(manifest.searchProviders.map((provider) => provider.id)).toEqual([
      'shopping.items',
    ]);
    expect(manifest.settings.map((setting) => setting.key)).toEqual([
      'shopping.restockPantry',
    ]);
    expect(manifest.events.publishes.map((event) => event.name)).toEqual([
      'shopping.item.purchased',
      'shopping.item.unpurchased',
    ]);
  });
});
