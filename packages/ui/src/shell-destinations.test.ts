import { describe, expect, it } from 'vitest';
import {
  globalDestinations,
  PHONE_DESTINATION_LIMIT,
} from './shell-destinations.js';

describe('globalDestinations', () => {
  it('stays at or under five destinations and does not list modules', () => {
    const member = globalDestinations({ showSettings: false });
    const admin = globalDestinations({ showSettings: true });
    expect(member.length).toBeLessThanOrEqual(PHONE_DESTINATION_LIMIT);
    expect(admin.length).toBeLessThanOrEqual(PHONE_DESTINATION_LIMIT);
    expect(admin.map((item) => item.id)).toEqual([
      'home',
      'apps',
      'switcher',
      'search',
      'settings',
    ]);
    expect(member.map((item) => item.id)).not.toContain('settings');
    expect(admin.map((item) => item.label).join(' ')).not.toContain('Recipes');
    expect(admin.find((item) => item.id === 'switcher')).toEqual({
      id: 'switcher',
      label: 'Switcher',
      href: null,
      icon: 'gallery-horizontal-end',
    });
    expect(
      globalDestinations({
        showSettings: true,
        settingsHref: '/settings/units',
      }).find((item) => item.id === 'settings')?.href,
    ).toBe('/settings/units');
  });
});
