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
  async create(@Body() body: unknown): Promise<CreatedUserResult> {
    try {
      return await this.users.create(body);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<UserAccount> {
    try {
      return await this.users.update(id, body);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  async deactivate(@Param('id') id: string): Promise<UserAccount> {
    try {
      return await this.users.deactivate(id);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  async reactivate(@Param('id') id: string): Promise<UserAccount> {
    try {
      return await this.users.reactivate(id);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post(':id/password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<PasswordResetResult> {
    try {
      return await this.users.resetPassword(id, body);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }
}
