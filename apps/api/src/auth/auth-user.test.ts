import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  isAuthenticatedUser,
  requireAuthenticatedUser,
  toAuthProfile,
  type AuthenticatedUser,
} from './auth-user.js';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: 'ada@example.com',
  username: null,
  displayName: 'Ada',
  role: 'ADMIN',
  active: true,
  sessionId: 'session-1',
  activeHousehold: { id: 'home', name: 'Home' },
  householdRole: 'MEMBER',
  memberships: [
    {
      id: 'member-1',
      userId: 'user-1',
      householdId: 'home',
      role: 'MEMBER',
    },
  ],
};

describe('authenticated user', () => {
  it('builds a profile without a password hash', () => {
    const profile = toAuthProfile(user);
    expect(profile.user.role).toBe('ADMIN');
    expect(profile.householdRole).toBe('MEMBER');
    expect(profile.activeHousehold?.name).toBe('Home');
    expect(profile).not.toHaveProperty('passwordHash');
    expect(profile.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(profile)).not.toContain('password');
  });

  it('requires a session user and rejects a role-only stub', () => {
    expect(isAuthenticatedUser(user)).toBe(true);
    expect(isAuthenticatedUser({ role: 'ADMIN' })).toBe(false);
    expect(requireAuthenticatedUser({ user })).toBe(user);
    expect(() => requireAuthenticatedUser({})).toThrow(UnauthorizedException);
  });
});
