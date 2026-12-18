import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminGuard, instanceAdminDenial } from './admin.guard.js';

describe('instanceAdminDenial', () => {
  it('allows only the instance ADMIN role', () => {
    expect(instanceAdminDenial('ADMIN')).toBeUndefined();
    expect(instanceAdminDenial('MEMBER')).toMatch(/Admin role is required/);
    expect(instanceAdminDenial('admin')).toMatch(/Admin role is required/);
    expect(instanceAdminDenial(undefined)).toMatch(/Admin role is required/);
  });
});

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('rejects a request with no session', () => {
    expect(() => guard.canActivate(contextWithUser(undefined))).toThrow(
      UnauthorizedException,
    );
  });

  it('rejects an instance member, including a household admin', () => {
    expect(() =>
      guard.canActivate(
        contextWithUser({ role: 'MEMBER', householdRole: 'ADMIN' }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('allows an instance admin, including a household member', () => {
    expect(
      guard.canActivate(
        contextWithUser({ role: 'ADMIN', householdRole: 'MEMBER' }),
      ),
    ).toBe(true);
  });
});

function contextWithUser(
  user: { role: string; householdRole?: string } | undefined,
): ExecutionContext {
  const request = user === undefined ? {} : { user };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}
