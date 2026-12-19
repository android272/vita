import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import type { ModuleUnitSystemDetail, UnitSystemSettings } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import { AdminGuard } from '../registry/admin.guard.js';
import { parseModuleId } from '../registry/module-manifest.js';
import {
  parseInstanceUnitSystemUpdate,
  parseModuleUnitSystemUpdate,
} from './parse-unit-system.js';
import { rethrowUnitSystem } from './unit-system-http.js';
import { UnitSystemService } from './unit-system.service.js';

/**
 * Instance default and per-module unit system.
 * Any signed-in member can read. Only an instance admin can change them.
 */
@Controller('settings/unit-system')
@UseGuards(AuthGuard)
export class UnitSystemController {
  constructor(private readonly unitSystem: UnitSystemService) {}

  @Get()
  async read(): Promise<UnitSystemSettings> {
    try {
      return await this.unitSystem.read();
    } catch (error: unknown) {
      rethrowUnitSystem(error);
    }
  }

  @Patch()
  @UseGuards(AdminGuard)
  async updateInstance(@Body() body: unknown): Promise<UnitSystemSettings> {
    try {
      const unitSystem = parseInstanceUnitSystemUpdate(body);
      return await this.unitSystem.setInstanceDefault(unitSystem);
    } catch (error: unknown) {
      rethrowUnitSystem(error);
    }
  }

  @Get('modules/:id')
  async readModule(@Param('id') id: string): Promise<ModuleUnitSystemDetail> {
    try {
      const moduleId = parseModuleId(id);
      return await this.unitSystem.readModule(moduleId);
    } catch (error: unknown) {
      rethrowUnitSystem(error);
    }
  }

  @Patch('modules/:id')
  @UseGuards(AdminGuard)
  async updateModule(
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ModuleUnitSystemDetail> {
    try {
      const moduleId = parseModuleId(id);
      const unitSystem = parseModuleUnitSystemUpdate(body);
      return await this.unitSystem.setModuleOverride(moduleId, unitSystem);
    } catch (error: unknown) {
      rethrowUnitSystem(error);
    }
  }
}
