import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { AuthProfile } from '@vita/types';
import type { Request, Response } from 'express';
import { AUTH_OPTIONS, type AuthOptions } from './auth-config.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './current-user.js';
import { toAuthProfile, type AuthenticatedUser } from './auth-user.js';
import { InvalidLoginBodyError } from './login-body.js';
import { InvalidCredentialsError } from './login-factor.js';
import { LoginRateLimitedError } from './login-rate-limit.js';
import {
  readSessionCookie,
  SESSION_COOKIE_NAME,
  sessionClearCookieOptions,
  sessionCookieOptions,
} from './session-cookie.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(AUTH_OPTIONS) private readonly options: AuthOptions,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthProfile> {
    try {
      const result = await this.auth.login(body);
      response.cookie(
        SESSION_COOKIE_NAME,
        result.signedToken,
        sessionCookieOptions({
          secure: this.options.cookieSecure,
          ttlSeconds: this.options.ttlSeconds,
        }),
      );
      return result.profile;
    } catch (error: unknown) {
      throw authHttpException(error, response);
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(readSessionCookie(request.headers.cookie));
    response.clearCookie(
      SESSION_COOKIE_NAME,
      sessionClearCookieOptions(this.options.cookieSecure),
    );
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthenticatedUser): AuthProfile {
    return toAuthProfile(user);
  }
}

function authHttpException(error: unknown, response: Response): Error {
  if (error instanceof InvalidCredentialsError) {
    return new UnauthorizedException('Invalid credentials.');
  }
  if (error instanceof LoginRateLimitedError) {
    response.setHeader('Retry-After', String(error.retryAfterSeconds));
    return new HttpException(
      'Too many login attempts. Try again later.',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (error instanceof InvalidLoginBodyError) {
    return new BadRequestException(error.message);
  }
  if (error instanceof Error) {
    return error;
  }
  return new Error('Login failed.');
}
