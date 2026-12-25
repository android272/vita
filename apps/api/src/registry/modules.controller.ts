import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { isAuthenticatedUser } from '../auth/auth-user.js';
import { AdminGuard } from './admin.guard.js';
import { rethrowAsHttp } from './http-errors.js';
import {
  ModuleRegistryService,
  type ModuleSummary,
} from './module-registry.service.js';
import { parseModuleId } from './module-manifest.js';
import { parseEnabledUpdate } from './parse-enabled-update.js';

@Controller('modules')
export class ModulesController {
  constructor(private readonly registry: ModuleRegistryService) {}

  @Get()
  async list(): Promise<ModuleSummary[]> {
    try {
      return await this.registry.list();
    } catch (error: unknown) {
      rethrowAsHttp(error);
    }
  }

  @Patch(':id')
  @UseGuards(AdminGuard)
  async setEnabled(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ModuleSummary> {
    try {
      const moduleId = parseModuleId(id);
      const enabled = parseEnabledUpdate(body);
      const actorUserId = isAuthenticatedUser(request.user)
        ? request.user.id
        : undefined;
      return await this.registry.setEnabled(moduleId, enabled, actorUserId);
    } catch (error: unknown) {
      rethrowAsHttp(error);
    }
  }
}
