import { describe, expect, it } from 'vitest';
import {
  canControlManagement,
  canSharePersonalData,
  isLoginCapableAdult,
  permissionsExceed,
} from './authority.js';
import type { LiveActor } from './grant-store.js';

const adult: LiveActor = {
  userId: 'adult',
  role: 'MEMBER',
  accountState: 'LOGIN_ENABLED',
  active: true,
};
const admin: LiveActor = {
  userId: 'admin',
  role: 'ADMIN',
  accountState: 'LOGIN_ENABLED',
  active: true,
};
const child: LiveActor = {
  userId: 'child',
  role: 'MEMBER',
  accountState: 'IDENTITY_ONLY',
  active: true,
};

describe('authority rules', () => {
  it('lets a personal owner share and refuses a server admin acting for someone else', () => {
    expect(canSharePersonalData(adult, 'adult')).toBe(true);
    expect(canSharePersonalData(admin, 'adult')).toBe(false);
  });

  it('lets only the login-capable adult control management of their data', () => {
    expect(isLoginCapableAdult(adult)).toBe(true);
    expect(canControlManagement(adult, adult)).toBe(true);
    expect(canControlManagement(admin, adult)).toBe(false);
    expect(canControlManagement(adult, child)).toBe(false);
  });

  it('rejects delegated permissions that exceed the grantor', () => {
    expect(permissionsExceed(['food_log:write'], ['food_log:read'])).toBe(true);
    expect(permissionsExceed(['food_log:read'], ['food_log:read'])).toBe(false);
  });
});
