import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import {
  requireAuthenticatedUser,
  type AuthenticatedUser,
} from './auth-user.js';

/** Signed-in user set by SessionGuard. Throws 401 when the request has none. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    return requireAuthenticatedUser(
      context.switchToHttp().getRequest<{ user?: unknown }>(),
    );
  },
);
