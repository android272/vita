import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { requireAuthenticatedUser } from './auth-user.js';
import { isSessionlessPath, readSessionCookie } from './session-cookie.js';

interface RequestWithSession {
  user?: unknown;
  path?: string;
  url?: string;
  headers?: { cookie?: string | string[] };
}

/**
 * Attaches the signed-in user when the session cookie is valid.
 * Routes stay open. AuthGuard and AdminGuard reject a missing user.
 * `/` and `/health` skip the session lookup so a cookie cannot hide
 * a database outage from the health check.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithSession>();
    if (isSessionlessPath(requestPath(request))) {
      return true;
    }
    const user = await this.auth.authenticate(
      readSessionCookie(cookieHeader(request.headers?.cookie)),
    );
    if (user === undefined) {
      delete request.user;
    } else {
      request.user = user;
    }
    return true;
  }
}

/** Requires a session. Does not check the instance role or the household role. */
@Injectable()
export class AuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    requireAuthenticatedUser(
      context.switchToHttp().getRequest<{ user?: unknown }>(),
    );
    return true;
  }
}

function cookieHeader(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) {
    return value.join('; ');
  }
  return value;
}

function requestPath(request: RequestWithSession): string {
  if (typeof request.path === 'string' && request.path !== '') {
    return request.path;
  }
  const url = request.url ?? '';
  const query = url.indexOf('?');
  return query === -1 ? url : url.slice(0, query);
}
