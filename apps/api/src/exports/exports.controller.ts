import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import { principalFromRequest } from '../authorization/authorization.service.js';
import { ExportNotFoundError, ExportService } from './export.service.js';

@Controller('exports')
@UseGuards(AuthGuard)
export class ExportsController {
  constructor(private readonly exports: ExportService) {}

  @Get(':moduleId/:resourceType/:resourceId')
  async exportOne(
    @Req() request: { user?: unknown },
    @Param('moduleId') moduleId: string,
    @Param('resourceType') resourceType: string,
    @Param('resourceId') resourceId: string,
  ): Promise<Record<string, unknown>> {
    try {
      const exported = await this.exports.exportRecord(
        principalFromRequest(request),
        moduleId,
        resourceType,
        resourceId,
      );
      return {
        moduleId: exported.moduleId,
        resourceType: exported.resourceType,
        resourceId: exported.resourceId,
        sensitivity: exported.sensitivity,
        record: exported.body,
      };
    } catch (error: unknown) {
      if (
        error instanceof ExportNotFoundError ||
        error instanceof AuthorizationDeniedError
      ) {
        throw new NotFoundException('Record was not found.');
      }
      throw error;
    }
  }
}
