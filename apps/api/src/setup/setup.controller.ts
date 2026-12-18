import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import type { SetupResult, SetupStatus } from '@vita/types';
import { accountHttpException } from '../users/account-http.js';
import { SetupService } from './setup.service.js';

/**
 * Public until setup completes. No session is required, and a session does
 * not reopen the route after an admin exists.
 */
@Controller('setup')
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  @Get('status')
  async status(): Promise<SetupStatus> {
    try {
      return await this.setup.status();
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: unknown): Promise<SetupResult> {
    try {
      return await this.setup.setup(body);
    } catch (error: unknown) {
      throw accountHttpException(error);
    }
  }
}
