import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { WorkspaceResponse } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import { readClientHouseholdId } from '../authorization/client-household.js';
import { principalFromRequest } from '../authorization/authorization.service.js';
import { rethrowPlatform } from '../platform/platform-http.js';
import { parseWorkspaceBody } from './workspace-http.js';
import { WorkspaceService } from './workspace.service.js';

/**
 * Workspace state for the signed-in user.
 * The user id is the session. A client household id is only a claim to check.
 */
@Controller('workspace')
@UseGuards(AuthGuard)
export class WorkspaceController {
  constructor(private readonly workspace: WorkspaceService) {}

  @Get(':moduleId')
  async read(
    @Req() request: { user?: unknown },
    @Param('moduleId') moduleId: string,
    @Query('householdId') householdId: unknown,
  ): Promise<WorkspaceResponse> {
    try {
      const claim = readClientHouseholdId(
        householdId === undefined ? {} : { householdId },
      );
      return await this.workspace.read(
        principalFromRequest(request),
        moduleId,
        claim.supplied ? claim.householdId : undefined,
      );
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }

  @Put(':moduleId')
  async write(
    @Req() request: { user?: unknown },
    @Param('moduleId') moduleId: string,
    @Body() body: unknown,
  ): Promise<WorkspaceResponse> {
    try {
      const parsed = parseWorkspaceBody(body);
      return await this.workspace.write(
        principalFromRequest(request),
        moduleId,
        parsed.document,
        parsed.clientHouseholdId,
      );
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }
}
