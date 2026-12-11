import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminGuard, moduleAdminDenial } from './admin.guard.js';

describe('moduleAdminDenial', () => {
  it('allows a missing role until household auth exists', () => {
    expect(moduleAdminDenial(undefined)).toBeUndefined();
  });

  it('allows an admin and rejects any other role', () => {
    expect(moduleAdminDenial('admin')).toBeUndefined();
    expect(moduleAdminDenial('member')).toMatch(/Admin role is required/);
    expect(moduleAdminDenial('')).toMatch(/Admin role is required/);
  });
});

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('allows a request that has no user yet', () => {
    expect(guard.canActivate(contextWithRole(undefined))).toBe(true);
  });

  it('rejects a member', () => {
    expect(() => guard.canActivate(contextWithRole('member'))).toThrow(
      ForbiddenException,
    );
  });
});

function contextWithRole(role: string | undefined): ExecutionContext {
  const request = role === undefined ? {} : { user: { role } };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}
