import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type {
  CreatedUserResult,
  PasswordResetResult,
  UserAccount,
} from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthenticatedUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.js';
import { AdminGuard } from '../registry/admin.guard.js';
import { accountHttpException } from './account-http.js';
import { UsersService } from './users.service.js';

/**
 * Instance administration. `AuthGuard` requires a session.
 * `AdminGuard` requires `User.role === ADMIN`. A household admin who is an
 * instance member is rejected.
 */
@Controller('users')
@UseGuards(AuthGuard, AdminGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  async list(): Promise<UserAccount[]> {
    try {
      return await this.users.list();
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: unknown,
  ): Promise<CreatedUserResult> {
    try {
      return await this.users.create(body, actor.id);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Patch(':id')
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<UserAccount> {
    try {
      return await this.users.update(id, body, actor.id);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  async deactivate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<UserAccount> {
    try {
      return await this.users.deactivate(id, new Date(), actor.id);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  async reactivate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<UserAccount> {
    try {
      return await this.users.reactivate(id, actor.id);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post(':id/password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<PasswordResetResult> {
    try {
      return await this.users.resetPassword(id, body, new Date(), actor.id);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }
}
