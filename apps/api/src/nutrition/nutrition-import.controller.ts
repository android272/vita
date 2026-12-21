import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { requireAuthenticatedUser } from '../auth/auth-user.js';
import { AdminGuard } from '../registry/admin.guard.js';
import type { UsdaImportJobStatus } from '../jobs/usda-import-queue.service.js';
import { UsdaImportQueueService } from '../jobs/usda-import-queue.service.js';
import { NutritionImportAuthorizer } from './nutrition-import.authorizer.js';
import {
  parseUsdaImportRequest,
  parseUsdaJobId,
  parseUsdaPruneRequest,
  rethrowNutritionImport,
} from './nutrition-import-http.js';
import type { NutritionImportRecord } from './nutrition-ingestion.service.js';
import type { UsdaPruneResult } from './usda-bulk-import.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';

interface QueuedUsdaImport {
  jobId: string;
  state: 'queued';
}

/**
 * Instance administration for the USDA bulk import.
 * AuthGuard and AdminGuard reject a missing session and a household member.
 * The handler also calls NutritionImportAuthorizer, which checks the user row
 * and AuthorizationService. The import reads a path inside USDA_IMPORT_ROOT.
 */
@Controller('nutrition/imports')
@UseGuards(AuthGuard, AdminGuard)
export class NutritionImportController {
  constructor(
    private readonly authorizer: NutritionImportAuthorizer,
    private readonly queue: UsdaImportQueueService,
    private readonly imports: UsdaBulkImportService,
  ) {}

  @Post('usda')
  @HttpCode(HttpStatus.ACCEPTED)
  async start(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<QueuedUsdaImport> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      const parsed = parseUsdaImportRequest(body);
      await this.imports.validateRequest({
        path: parsed.path,
        datasetVersion: parsed.datasetVersion,
        includeBranded: parsed.includeBranded,
        keepStaging: parsed.keepStaging,
        requireImportRoot: true,
      });
      const jobId = await this.queue.enqueue({
        path: parsed.path,
        datasetVersion: parsed.datasetVersion,
        includeBranded: parsed.includeBranded,
        keepStaging: parsed.keepStaging,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
      });
      return { jobId, state: 'queued' };
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Get('usda/jobs/:jobId')
  async status(
    @Req() request: { user?: unknown },
    @Param('jobId') jobId: string,
  ): Promise<UsdaImportJobStatus> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      return await this.queue.getStatus(parseUsdaJobId(jobId));
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Post('usda/prune')
  @HttpCode(HttpStatus.OK)
  async prune(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<UsdaPruneResult> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      const parsed = parseUsdaPruneRequest(body);
      return await this.imports.pruneStaging(parsed.importId);
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Get(':id')
  async read(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
  ): Promise<NutritionImportRecord> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      return await this.imports.getImport(id);
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }
}
