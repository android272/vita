import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { requireAuthenticatedUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { AdminGuard } from '../registry/admin.guard.js';
import type { UsdaImportJobStatus } from '../jobs/reference-import-queue.service.js';
import { ReferenceImportQueueService } from '../jobs/reference-import-queue.service.js';
import { NutritionImportAuthorizer } from './nutrition-import.authorizer.js';
import {
  UsdaImportBusyError,
  parseCnfDownloadRequest,
  parseCnfImportRequest,
  parseCnfPruneRequest,
  parseCnfUploadVersion,
  parseUsdaDownloadRequest,
  parseUsdaImportRequest,
  parseUsdaJobId,
  parseUsdaPruneRequest,
  InvalidUsdaImportRequestError,
  parseUsdaResumeRequest,
  parseUsdaUploadVersion,
  rethrowNutritionImport,
} from './nutrition-import-http.js';
import type { ReferenceImportRecord } from './nutrition-ingestion.service.js';
import type { UsdaPruneResult } from './usda-bulk-import.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';
import { officialUsdaDataset } from './usda-datasets.js';
import {
  UsdaOverviewService,
  type UsdaNutritionOverview,
} from './usda-overview.service.js';
import { createUsdaTempDir, removeUsdaTempDir } from './usda-temp.js';
import { UsdaZipUploadInterceptor, readUsdaZipUpload } from './usda-upload.js';
import { extractUsdaZip } from './usda-zip.js';
import { discoverUsdaDatasetDirectories } from './usda-files.js';
import { CnfBulkImportService } from './cnf/cnf-bulk-import.service.js';
import type { CnfPruneResult } from './cnf/cnf-bulk-import.service.js';
import { officialCnfDataset } from './cnf/cnf-datasets.js';
import {
  CnfOverviewService,
  type CnfNutritionOverview,
} from './cnf/cnf-overview.service.js';
import { CnfZipUploadInterceptor, readCnfZipUpload } from './cnf/cnf-upload.js';
import { extractCnfZip, missingCnfRequiredCsvFiles } from './cnf/cnf-zip.js';
import { discoverCnfDatasetDirectories } from './cnf/cnf-files.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

interface QueuedUsdaImport {
  jobId: string;
  state: 'queued';
}

interface QueuedUsdaBatch {
  batchId: string;
  state: 'queued';
  jobs: Array<{ datasetId: string; jobId: string; state: 'queued' }>;
}

/**
 * Instance administration for the USDA bulk import.
 * AuthGuard and AdminGuard reject a missing session and a household member.
 * The handler also calls NutritionImportAuthorizer, which checks the user row
 * and AuthorizationService. Path imports read USDA_IMPORT_ROOT. Download and
 * upload jobs use a managed temporary directory and never run on catalog reads.
 */
@Controller('reference-data/imports')
@UseGuards(AuthGuard, AdminGuard)
export class NutritionImportController {
  constructor(
    private readonly authorizer: NutritionImportAuthorizer,
    private readonly queue: ReferenceImportQueueService,
    private readonly imports: UsdaBulkImportService,
    private readonly overviewService: UsdaOverviewService,
    private readonly cnfImports: CnfBulkImportService,
    private readonly cnfOverviewService: CnfOverviewService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  @Get('usda/overview')
  async overview(
    @Req() request: { user?: unknown },
  ): Promise<UsdaNutritionOverview> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      return await this.overviewService.overview();
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Post('usda/download')
  @HttpCode(HttpStatus.ACCEPTED)
  async download(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<QueuedUsdaBatch> {
    const workDirs: string[] = [];
    const queuedDirs = new Set<string>();
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const parsed = parseUsdaDownloadRequest(body);
      const batchId = crypto.randomUUID();
      const jobs: QueuedUsdaBatch['jobs'] = [];
      for (const [index, datasetId] of parsed.datasets.entries()) {
        const dataset = officialUsdaDataset(datasetId);
        const workDir = await createUsdaTempDir();
        workDirs.push(workDir);
        const jobId = await this.queue.enqueueAcquire({
          sourceCode: 'USDA_FDC',
          domain: 'nutrition',
          source: 'download',
          datasetId: dataset.id,
          datasetVersion: dataset.datasetVersion,
          downloadUrl: dataset.downloadUrl,
          zipPath: null,
          workDir,
          includeBranded: false,
          keepStaging: false,
          requestedByUserId: user.id,
          activeHouseholdId: user.activeHousehold?.id ?? null,
          batchId,
          datasetIndex: index + 1,
          datasetCount: parsed.datasets.length,
        });
        queuedDirs.add(workDir);
        jobs.push({ datasetId: dataset.id, jobId, state: 'queued' });
      }
      await this.recordAdmin(user.id, 'usda_download', batchId, {
        variant: parsed.datasets.join(','),
      });
      return { batchId, state: 'queued', jobs };
    } catch (error: unknown) {
      await Promise.all(
        workDirs
          .filter((directory) => !queuedDirs.has(directory))
          .map((directory) => removeUsdaTempDir(directory)),
      );
      rethrowNutritionImport(error);
    }
  }

  @Post('usda/upload')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(UsdaZipUploadInterceptor)
  async upload(
    @Req() request: { user?: unknown },
    @UploadedFile() file: unknown,
    @Body() body: unknown,
  ): Promise<QueuedUsdaBatch> {
    let workDir: string | null = null;
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const uploaded = readUsdaZipUpload(file);
      workDir = uploaded.workDir;
      const version = parseUsdaUploadVersion(
        typeof body === 'object' && body !== null && 'datasetVersion' in body
          ? (body as { datasetVersion?: unknown }).datasetVersion
          : undefined,
      );
      const zipBytes = await readFile(uploaded.path);
      const extractDir = join(workDir, 'extracted');
      await extractUsdaZip(zipBytes, extractDir);
      await discoverUsdaDatasetDirectories(extractDir);
      const batchId = crypto.randomUUID();
      const jobId = await this.queue.enqueueAcquire({
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        source: 'upload',
        datasetId: 'upload',
        datasetVersion: version,
        downloadUrl: null,
        zipPath: uploaded.path,
        workDir,
        includeBranded: false,
        keepStaging: false,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
        batchId,
        datasetIndex: 1,
        datasetCount: 1,
      });
      workDir = null;
      await this.recordAdmin(user.id, 'usda_upload', batchId, {
        variant: 'upload',
      });
      return {
        batchId,
        state: 'queued',
        jobs: [{ datasetId: 'upload', jobId, state: 'queued' }],
      };
    } catch (error: unknown) {
      if (workDir === null && isUploadedWorkDir(file)) {
        workDir = file.destination;
      }
      await removeUsdaTempDir(workDir);
      rethrowNutritionImport(error);
    }
  }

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
      await this.assertIdle();
      const parsed = parseUsdaImportRequest(body);
      await this.imports.validateRequest({
        path: parsed.path,
        datasetVersion: parsed.datasetVersion,
        includeBranded: parsed.includeBranded,
        keepStaging: parsed.keepStaging,
        requireImportRoot: true,
      });
      const jobId = await this.queue.enqueue({
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        path: parsed.path,
        datasetVersion: parsed.datasetVersion,
        includeBranded: parsed.includeBranded,
        keepStaging: parsed.keepStaging,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
      });
      await this.recordAdmin(user.id, 'usda_path_import', jobId, {
        variant: 'path',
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
      const result = await this.imports.pruneStaging(parsed.importId);
      await this.recordAdmin(user.id, 'usda_prune', parsed.importId ?? 'all', {
        variant: 'prune',
      });
      return result;
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.ACCEPTED)
  async resume(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<QueuedUsdaImport> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const parsed = parseUsdaResumeRequest(body);
      const stored = await this.imports.getImport(id);
      if (!stored.resumable) {
        throw new InvalidUsdaImportRequestError(
          `Nutrition import ${stored.id} cannot be resumed.`,
        );
      }
      const jobId = await this.queue.enqueue({
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        path: parsed.path,
        datasetVersion: stored.datasetVersion,
        includeBranded: false,
        keepStaging: false,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
        resumeImportId: stored.id,
      });
      await this.recordAdmin(user.id, 'usda_resume', stored.id, {
        variant: 'path',
      });
      return { jobId, state: 'queued' };
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Post(':id/resume/upload')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(UsdaZipUploadInterceptor)
  async resumeUpload(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @UploadedFile() file: unknown,
  ): Promise<QueuedUsdaBatch> {
    let workDir: string | null = null;
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const stored = await this.imports.getImport(id);
      if (!stored.resumable) {
        throw new InvalidUsdaImportRequestError(
          `Nutrition import ${stored.id} cannot be resumed.`,
        );
      }
      const uploaded = readUsdaZipUpload(file);
      workDir = uploaded.workDir;
      const zipBytes = await readFile(uploaded.path);
      const extractDir = join(workDir, 'extracted');
      await extractUsdaZip(zipBytes, extractDir);
      await discoverUsdaDatasetDirectories(extractDir);
      const batchId = crypto.randomUUID();
      const jobId = await this.queue.enqueueAcquire({
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        source: 'upload',
        datasetId: 'upload',
        datasetVersion: stored.datasetVersion,
        downloadUrl: null,
        zipPath: uploaded.path,
        workDir,
        includeBranded: false,
        keepStaging: false,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
        batchId,
        datasetIndex: 1,
        datasetCount: 1,
        resumeImportId: stored.id,
      });
      workDir = null;
      await this.recordAdmin(user.id, 'usda_resume', stored.id, {
        variant: 'upload',
      });
      return {
        batchId,
        state: 'queued',
        jobs: [{ datasetId: 'upload', jobId, state: 'queued' }],
      };
    } catch (error: unknown) {
      if (workDir === null && isUploadedWorkDir(file)) {
        workDir = file.destination;
      }
      await removeUsdaTempDir(workDir);
      rethrowNutritionImport(error);
    }
  }

  @Post(':id/resume/download')
  @HttpCode(HttpStatus.ACCEPTED)
  async resumeDownload(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
  ): Promise<QueuedUsdaBatch> {
    const workDirs: string[] = [];
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const stored = await this.imports.getImport(id);
      if (!stored.resumable) {
        throw new InvalidUsdaImportRequestError(
          `Nutrition import ${stored.id} cannot be resumed.`,
        );
      }
      const datasetId = await this.imports.resumeAcquireDatasetId(stored.id);
      if (datasetId !== 'foundation' && datasetId !== 'sr_legacy') {
        throw new InvalidUsdaImportRequestError(
          'This import was not started from an official download. Supply the original file again.',
        );
      }
      const dataset = officialUsdaDataset(datasetId);
      const workDir = await createUsdaTempDir();
      workDirs.push(workDir);
      const batchId = crypto.randomUUID();
      const jobId = await this.queue.enqueueAcquire({
        sourceCode: 'USDA_FDC',
        domain: 'nutrition',
        source: 'download',
        datasetId: dataset.id,
        datasetVersion: dataset.datasetVersion,
        downloadUrl: dataset.downloadUrl,
        zipPath: null,
        workDir,
        includeBranded: false,
        keepStaging: false,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
        batchId,
        datasetIndex: 1,
        datasetCount: 1,
        resumeImportId: stored.id,
      });
      await this.recordAdmin(user.id, 'usda_resume', stored.id, {
        variant: 'download',
      });
      return {
        batchId,
        state: 'queued',
        jobs: [{ datasetId: dataset.id, jobId, state: 'queued' }],
      };
    } catch (error: unknown) {
      await Promise.all(
        workDirs.map((directory) => removeUsdaTempDir(directory)),
      );
      rethrowNutritionImport(error);
    }
  }

  @Get('cnf/overview')
  async cnfOverview(
    @Req() request: { user?: unknown },
  ): Promise<CnfNutritionOverview> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      return await this.cnfOverviewService.overview();
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Post('cnf/download')
  @HttpCode(HttpStatus.ACCEPTED)
  async cnfDownload(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<QueuedUsdaBatch> {
    let workDir: string | null = null;
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const parsed = parseCnfDownloadRequest(body);
      const dataset = officialCnfDataset(parsed.dataset);
      workDir = await createUsdaTempDir();
      const batchId = crypto.randomUUID();
      const jobId = await this.queue.enqueueCnfAcquire({
        sourceCode: 'CNF',
        domain: 'nutrition',
        source: 'download',
        datasetId: dataset.id,
        datasetVersion: dataset.datasetVersion,
        downloadUrl: dataset.downloadUrl,
        zipPath: null,
        workDir,
        keepStaging: false,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
        batchId,
        datasetIndex: 1,
        datasetCount: 1,
      });
      workDir = null;
      await this.recordAdmin(user.id, 'cnf_download', batchId, {
        variant: dataset.id,
      });
      return {
        batchId,
        state: 'queued',
        jobs: [{ datasetId: dataset.id, jobId, state: 'queued' }],
      };
    } catch (error: unknown) {
      await removeUsdaTempDir(workDir);
      rethrowNutritionImport(error);
    }
  }

  @Post('cnf/upload')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(CnfZipUploadInterceptor)
  async cnfUpload(
    @Req() request: { user?: unknown },
    @UploadedFile() file: unknown,
    @Body() body: unknown,
  ): Promise<QueuedUsdaBatch> {
    let workDir: string | null = null;
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const uploaded = readCnfZipUpload(file);
      workDir = uploaded.workDir;
      const version = parseCnfUploadVersion(
        typeof body === 'object' && body !== null && 'datasetVersion' in body
          ? (body as { datasetVersion?: unknown }).datasetVersion
          : undefined,
      );
      const zipBytes = await readFile(uploaded.path);
      const missing = missingCnfRequiredCsvFiles(zipBytes);
      if (missing.length > 0) {
        throw new NutritionIngestionError(
          `CNF zip is missing required files: ${missing.join(', ')}.`,
        );
      }
      const extractDir = join(workDir, 'extracted');
      await extractCnfZip(zipBytes, extractDir);
      await discoverCnfDatasetDirectories(extractDir);
      const batchId = crypto.randomUUID();
      const jobId = await this.queue.enqueueCnfAcquire({
        sourceCode: 'CNF',
        domain: 'nutrition',
        source: 'upload',
        datasetId: 'upload',
        datasetVersion: version,
        downloadUrl: null,
        zipPath: uploaded.path,
        workDir,
        keepStaging: false,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
        batchId,
        datasetIndex: 1,
        datasetCount: 1,
      });
      workDir = null;
      await this.recordAdmin(user.id, 'cnf_upload', batchId, {
        variant: 'upload',
      });
      return {
        batchId,
        state: 'queued',
        jobs: [{ datasetId: 'upload', jobId, state: 'queued' }],
      };
    } catch (error: unknown) {
      if (workDir === null && isUploadedWorkDir(file)) {
        workDir = file.destination;
      }
      await removeUsdaTempDir(workDir);
      rethrowNutritionImport(error);
    }
  }

  @Post('cnf')
  @HttpCode(HttpStatus.ACCEPTED)
  async cnfStart(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<QueuedUsdaImport> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      await this.assertIdle();
      const parsed = parseCnfImportRequest(body);
      await this.cnfImports.validateRequest({
        path: parsed.path,
        datasetVersion: parsed.datasetVersion,
        keepStaging: parsed.keepStaging,
        requireImportRoot: true,
      });
      const jobId = await this.queue.enqueueCnf({
        sourceCode: 'CNF',
        domain: 'nutrition',
        path: parsed.path,
        datasetVersion: parsed.datasetVersion,
        keepStaging: parsed.keepStaging,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
      });
      await this.recordAdmin(user.id, 'cnf_path_import', jobId, {
        variant: 'path',
      });
      return { jobId, state: 'queued' };
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Get('cnf/jobs/:jobId')
  async cnfStatus(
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

  @Post('cnf/prune')
  @HttpCode(HttpStatus.OK)
  async cnfPrune(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<CnfPruneResult> {
    try {
      const user = requireAuthenticatedUser(request);
      await this.authorizer.assertCanImport(
        user.id,
        user.activeHousehold?.id ?? null,
      );
      const parsed = parseCnfPruneRequest(body);
      const result = await this.cnfImports.pruneStaging(parsed.importId);
      await this.recordAdmin(user.id, 'cnf_prune', parsed.importId ?? 'all', {
        variant: 'prune',
      });
      return result;
    } catch (error: unknown) {
      rethrowNutritionImport(error);
    }
  }

  @Get(':id')
  async read(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
  ): Promise<ReferenceImportRecord> {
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

  private async assertIdle(): Promise<void> {
    if (await this.queue.hasActiveWork()) {
      throw new UsdaImportBusyError();
    }
  }

  private async recordAdmin(
    userId: string,
    adminAction: string,
    resourceId: string,
    metadata: { [key: string]: string | number | boolean | null },
  ): Promise<void> {
    if (this.audit === undefined) {
      return;
    }
    await this.audit.record({
      actor: { userId, kind: 'USER' },
      action: 'ADMIN_ACTION',
      resourceType: 'nutrition_import',
      resourceId,
      moduleId: 'core',
      context: 'ADMIN',
      metadata: { adminAction, ...metadata },
    });
  }
}

function isUploadedWorkDir(file: unknown): file is { destination: string } {
  return (
    typeof file === 'object' &&
    file !== null &&
    'destination' in file &&
    typeof (file as { destination?: unknown }).destination === 'string'
  );
}
