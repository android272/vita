import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AuthGuard, SessionGuard } from './auth.guard.js';
import type { AuthenticatedUser } from './auth-user.js';
import type { AuthService } from './auth.service.js';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: null,
  username: 'ada',
  displayName: 'Ada',
  role: 'MEMBER',
  active: true,
  sessionId: 'session-1',
  activeHousehold: null,
  householdRole: null,
  memberships: [],
};

describe('AuthGuard', () => {
  const guard = new AuthGuard();

  it('rejects a request with no session and allows a signed-in member', () => {
    expect(() => guard.canActivate(context({}))).toThrow(UnauthorizedException);
    expect(guard.canActivate(context({ user }))).toBe(true);
  });
});

describe('SessionGuard', () => {
  it('skips health and attaches the user from the cookie', async () => {
    const seen: Array<string | undefined> = [];
    const auth = {
      authenticate: (token: string | undefined) => {
        seen.push(token);
        return Promise.resolve(token === 'good' ? user : undefined);
      },
    } as AuthService;
    const guard = new SessionGuard(auth);

    const health = {
      path: '/health',
      headers: { cookie: 'vita_session=good' },
    };
    expect(await guard.canActivate(context(health))).toBe(true);
    expect(seen).toEqual([]);
    expect(health).not.toHaveProperty('user');

    const request: {
      path: string;
      headers: { cookie: string };
      user?: unknown;
    } = {
      path: '/auth/me',
      headers: { cookie: 'vita_session=good' },
      user: { stale: true },
    };
    expect(await guard.canActivate(context(request))).toBe(true);
    expect(request.user).toBe(user);

    request.headers.cookie = 'vita_session=bad';
    expect(await guard.canActivate(context(request))).toBe(true);
    expect(request.user).toBeUndefined();
    expect(seen).toEqual(['good', 'bad']);
  });
});

function context(request: object): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}
