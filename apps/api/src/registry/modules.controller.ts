import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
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
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ModuleSummary> {
    try {
      const moduleId = parseModuleId(id);
      const enabled = parseEnabledUpdate(body);
      return await this.registry.setEnabled(moduleId, enabled);
    } catch (error: unknown) {
      rethrowAsHttp(error);
    }
  }
}
