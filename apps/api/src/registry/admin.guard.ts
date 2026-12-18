import {
  CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

interface RequestWithUser {
  user?: {
    /** Instance role. Household role is a different field and is not read here. */
    role?: string;
    householdRole?: string;
  };
}

/**
 * Module enablement is instance administration.
 * `ADMIN` is `User.role`. `HouseholdMember.role` does not grant this route.
 * A missing user is unauthenticated. Any other instance role is forbidden.
 */
export function instanceAdminDenial(
  role: string | undefined,
): string | undefined {
  if (role === 'ADMIN') {
    return undefined;
  }
  return 'Admin role is required to enable or disable modules.';
}

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    if (request.user === undefined) {
      throw new UnauthorizedException('Authentication is required.');
    }
    const denial = instanceAdminDenial(request.user.role);
    if (denial !== undefined) {
      throw new ForbiddenException(denial);
    }
    return true;
  }
}
