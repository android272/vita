import {
  CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

interface RequestWithUser {
  user?: {
    role?: string;
  };
}

/**
 * Household auth does not exist yet, so a request with no role is allowed.
 * Stored account roles are ADMIN and MEMBER. This stub still checks the
 * placeholder `admin` until password login replaces the lookup.
 * When auth sets `request.user.role`, only `admin` may change modules.
 * Any other role is rejected here.
 */
export function moduleAdminDenial(
  role: string | undefined,
): string | undefined {
  if (role === undefined || role === 'admin') {
    return undefined;
  }
  return 'Admin role is required to enable or disable modules.';
}

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const denial = moduleAdminDenial(request.user?.role);
    if (denial !== undefined) {
      throw new ForbiddenException(denial);
    }
    return true;
  }
}
