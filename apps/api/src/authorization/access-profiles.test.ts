import { describe, expect, it } from 'vitest';
import {
  builtinProfilePermissions,
  narrowPermissions,
  permissionsForProfile,
} from './access-profiles.js';

describe('access profiles', () => {
  it('maps view-only onto the declared read primitive', () => {
    expect(
      builtinProfilePermissions('view-only', [
        'food_log:read',
        'food_log:write',
      ]),
    ).toEqual(['food_log:read']);
  });

  it('maps a module profile through capabilities onto primitives', () => {
    expect(
      permissionsForProfile('view-only', {
        permissions: ['pantry:read', 'pantry:write'],
        capabilities: [
          {
            id: 'view-inventory',
            label: 'View inventory',
            permissions: ['pantry:read'],
          },
        ],
        accessProfiles: [
          {
            id: 'view-only',
            label: 'View only',
            capabilities: ['view-inventory'],
          },
        ],
      }),
    ).toEqual(['pantry:read']);
  });

  it('narrows a share so it cannot widen module capabilities', () => {
    expect(
      narrowPermissions(['pantry:read', 'pantry:write'], ['pantry:read']),
    ).toEqual(['pantry:read']);
  });
});
