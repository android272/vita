import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SessionRepository } from '../repository/session.repository.js';
import {
  AUTH_OPTIONS,
  readAuthOptions,
  readSessionSecret,
  SESSION_SECRET,
  type AuthOptions,
} from './auth-config.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { SessionGuard } from './auth.guard.js';
import { LOGIN_FACTORS, type LoginFactor } from './login-factor.js';
import { LoginRateLimiter } from './login-rate-limit.js';
import { PasswordHasher } from './password-hasher.js';
import { PasswordLoginFactor } from './password-login-factor.js';

@Module({
  controllers: [AuthController],
  providers: [
    PasswordHasher,
    PasswordLoginFactor,
    SessionRepository,
    AuthService,
    SessionGuard,
    {
      provide: SESSION_SECRET,
      useFactory: (): string => readSessionSecret(),
    },
    {
      provide: AUTH_OPTIONS,
      useFactory: (): AuthOptions => readAuthOptions(),
    },
    {
      provide: LOGIN_FACTORS,
      useFactory: (password: PasswordLoginFactor): LoginFactor[] => [password],
      inject: [PasswordLoginFactor],
    },
    {
      provide: LoginRateLimiter,
      useFactory: (options: AuthOptions): LoginRateLimiter => {
        return new LoginRateLimiter(
          options.loginMaxAttempts,
          options.loginWindowMs,
        );
      },
      inject: [AUTH_OPTIONS],
    },
    {
      provide: APP_GUARD,
      useExisting: SessionGuard,
    },
  ],
  exports: [AuthService, PasswordHasher],
})
export class AuthModule {}
