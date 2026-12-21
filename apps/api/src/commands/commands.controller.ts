import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  CommandDispatchResponse,
  CommandMatchHit,
  CommandSummary,
} from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import { principalFromRequest } from '../authorization/authorization.service.js';
import { rethrowPlatform } from '../platform/platform-http.js';
import { parseCommandDispatch, parseCommandQuery } from './command-http.js';
import { CommandService } from './command-service.js';

/**
 * Command catalog and dispatcher for the shell.
 * `GET /commands/match` never runs a handler.
 */
@Controller('commands')
@UseGuards(AuthGuard)
export class CommandsController {
  constructor(private readonly commands: CommandService) {}

  @Get()
  async list(@Req() request: { user?: unknown }): Promise<CommandSummary[]> {
    try {
      return await this.commands.list(principalFromRequest(request));
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }

  @Get('match')
  async match(
    @Req() request: { user?: unknown },
    @Query('q') query: unknown,
  ): Promise<CommandMatchHit[]> {
    try {
      return await this.commands.match(
        principalFromRequest(request),
        parseCommandQuery(query),
      );
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }

  @Post(':id/dispatch')
  async dispatch(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<CommandDispatchResponse> {
    try {
      return await this.commands.dispatch(
        principalFromRequest(request),
        id,
        parseCommandDispatch(body),
      );
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }
}
