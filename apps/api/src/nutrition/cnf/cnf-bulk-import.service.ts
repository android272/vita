import { Injectable, Logger } from '@nestjs/common';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  NutritionImportRunError,
  NutritionIngestionError,
} from '../nutrition-ingestion.error.js';
import { readReferenceDatasetVersion } from '../../reference-data/pipeline/reference-import-core.service.js';
import {
  ReferenceImportCoreService,
  type ReferenceAcquireDurations,
  type ReferenceBulkImportResult,
  type ReferenceDatasetImportResult,
  type ReferenceImportProgress,
  type ReferenceImportRecord,
} from '../../reference-data/pipeline/reference-import-core.service.js';
import { ReferenceImportReportBuilder } from '../../reference-data/pipeline/reference-import-report.js';
import { ReferenceSourceRegistry } from '../../reference-data/pipeline/reference-source-registry.js';
import { createNutritionWriterRegistry } from '../create-nutrition-import-core.js';
import type { NutritionTranslationWriter } from '../nutrition-translation.writer.js';
import { extractNutritionZip } from '../nutrition-zip.js';
import { UsdaSourceAdapter } from '../usda-source.adapter.js';
import { readUsdaImportRoot } from '../usda-path.js';
import { readCnfEncoding, type CnfEncoding } from './cnf-encoding.js';
import { discoverCnfDatasetDirectories } from './cnf-files.js';
import { resolveCnfImportPath } from './cnf-path.js';
import { EncodedCnfSourceAdapter } from './cnf-source.adapter.js';
import { nutritionCountsFrom } from '../nutrition-source-counts.js';

export interface CnfDatasetImportResult extends ReferenceDatasetImportResult {
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
}

export interface CnfBulkImportResult {
  datasets: CnfDatasetImportResult[];
  skippedDirectories: ReferenceBulkImportResult['skippedDirectories'];
}

export interface CnfBulkImportRequest {
  path: string;
  datasetVersion: string;
  keepStaging: boolean;
  encoding?: string;
  /**
   * True for the API and the import job. The path must stay inside USDA_IMPORT_ROOT.
   * The CLI sets this false so an operator can pass an absolute path when the root is unset.
   */
  requireImportRoot?: boolean;
  /**
   * When set, the path must stay inside this managed temporary directory.
   * Used by admin download and zip upload. USDA_IMPORT_ROOT is not required.
   */
  managedRoot?: string;
  acquireDurations?: ReferenceAcquireDurations;
}

export interface CnfPruneImportResult {
  importId: string;
  source: 'CNF';
  datasetVersion: string;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  stagingPurgedAt: string;
  stagingRowCount: number;
  alreadyPurged: boolean;
  rowsDeleted: number;
}

export interface CnfPruneResult {
  imports: CnfPruneImportResult[];
  purgedImportCount: number;
  purgedRowCount: number;
}

/**
 * CNF entry point for the shared nutrition import core.
 * It accepts an operator-provided ZIP or extracted directory, never downloads,
 * and deletes temporary extracted files afterward.
 */
@Injectable()
export class CnfBulkImportService {
  private readonly logger = new Logger(CnfBulkImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly core: ReferenceImportCoreService,
    private readonly linkedFoods?: ConstructorParameters<
      typeof NutritionTranslationWriter
    >[1],
  ) {}

  async validateRequest(request: CnfBulkImportRequest): Promise<void> {
    readReferenceDatasetVersion(request.datasetVersion);
    const resolved = await resolveCnfImportPath({
      requestedPath: request.path,
      root: importRoot(request),
      cwd: process.cwd(),
      requireRoot:
        request.managedRoot !== undefined || request.requireImportRoot === true,
    });
    if (resolved.kind === 'directory') {
      await discoverCnfDatasetDirectories(resolved.resolved);
    }
  }

  async importFromPath(
    request: CnfBulkImportRequest,
    hooks: {
      onProgress?: (progress: ReferenceImportProgress) => void | Promise<void>;
    } = {},
  ): Promise<CnfBulkImportResult> {
    const encoding = readCnfEncoding(request.encoding);
    const datasetVersion = readReferenceDatasetVersion(request.datasetVersion);
    const resolved = await resolveCnfImportPath({
      requestedPath: request.path,
      root: importRoot(request),
      cwd: process.cwd(),
      requireRoot:
        request.managedRoot !== undefined || request.requireImportRoot === true,
    });
    const temps: string[] = [];
    try {
      let datasetPath = resolved.resolved;
      if (resolved.kind === 'zip') {
        const extractDir = await mkdtemp(join(tmpdir(), 'vita-cnf-'));
        temps.push(extractDir);
        const zipBytes = await readFile(resolved.resolved);
        await extractNutritionZip(zipBytes, extractDir, { label: 'CNF' });
        datasetPath = extractDir;
        this.logger.log('Extracted CNF zip to a temporary directory.');
      }
      await discoverCnfDatasetDirectories(datasetPath);
      const core =
        encoding === 'utf-8' ? this.core : this.coreForEncoding(encoding);
      const imported = await core.importFromPath(
        {
          source: 'CNF',
          path: datasetPath,
          datasetVersion,
          keepStaging: request.keepStaging,
          options: { encoding },
          acquireDurations: request.acquireDurations,
        },
        hooks,
      );
      return {
        datasets: imported.datasets.map((dataset) => ({
          ...dataset,
          ...nutritionCountsFrom(dataset),
        })),
        skippedDirectories: imported.skippedDirectories,
      };
    } finally {
      await Promise.all(
        temps.map((path) => rm(path, { recursive: true, force: true })),
      );
    }
  }

  async listImports(limit = 10): Promise<ReferenceImportRecord[]> {
    const take = Math.min(Math.max(limit, 1), 50);
    const rows = await this.prisma.referenceImport.findMany({
      where: { sourceCode: 'CNF' },
      orderBy: { loadedAt: 'desc' },
      take,
    });
    const records: ReferenceImportRecord[] = [];
    for (const row of rows) {
      records.push(await this.core.getImport(row.id));
    }
    return records;
  }

  async catalogStatus(): Promise<{
    lastDatasetVersion: string | null;
    lastImportedAt: string | null;
    foodCount: number;
    nutrientCount: number;
    portionCount: number;
  }> {
    const latest = await this.prisma.referenceImport.findFirst({
      where: { sourceCode: 'CNF', translationStatus: 'SUCCEEDED' },
      orderBy: { translatedAt: 'desc' },
    });
    const foodCount = await this.prisma.sourceRecord.count({
      where: {
        sourceCode: 'CNF',
        canonicalEntity: { deletedAt: null, foodProfile: { isNot: null } },
      },
    });
    const nutrientCount = await this.prisma.nutrient.count();
    const portionCount = await this.prisma.foodPortion.count({
      where: { suppliedSourceCode: 'CNF' },
    });
    return {
      lastDatasetVersion: latest?.datasetVersion ?? null,
      lastImportedAt:
        latest?.translatedAt?.toISOString() ??
        latest?.loadedAt.toISOString() ??
        null,
      foodCount,
      nutrientCount,
      portionCount,
    };
  }

  async retainedStaging(): Promise<ReferenceImportRecord[]> {
    const rows = await this.prisma.referenceImport.findMany({
      where: { sourceCode: 'CNF', stagingPurgedAt: null },
      orderBy: { loadedAt: 'desc' },
    });
    const records: ReferenceImportRecord[] = [];
    for (const row of rows) {
      records.push(await this.core.getImport(row.id));
    }
    return records;
  }

  async recordAcquireFailure(input: {
    datasetVersion: string;
    keepStaging: boolean;
    importId: string | null;
    error: unknown;
    downloadingMs: number | null;
    extractingMs: number | null;
  }): Promise<void> {
    if (input.importId !== null) {
      await this.core.saveAcquireDurations(input.importId, {
        downloadingMs: input.downloadingMs,
        extractingMs: input.extractingMs,
      });
      return;
    }
    if (
      input.error instanceof NutritionImportRunError &&
      input.error.importId
    ) {
      await this.core.saveAcquireDurations(input.error.importId, {
        downloadingMs: input.downloadingMs,
        extractingMs: input.extractingMs,
      });
      return;
    }
    const builder = new ReferenceImportReportBuilder();
    builder.setAcquireDurations({
      downloadingMs: input.downloadingMs,
      extractingMs: input.extractingMs,
    });
    builder.markFailed(
      input.extractingMs === null ? 'downloading' : 'extracting',
    );
    const message =
      input.error instanceof Error ? input.error.message : 'CNF import failed.';
    await this.prisma.referenceImport.create({
      data: {
        sourceCode: 'CNF',
        domain: 'nutrition',
        transformationVersion: 'test-1',
        licenseSnapshot: {
          licenseName: null,
          licenseUrl: null,
          extraLicenseName: null,
          extraLicenseUrl: null,
          attributionText: 'test',
          redistributionPolicy: 'unknown',
        },
        datasetVersion: readReferenceDatasetVersion(input.datasetVersion),
        loadedAt: new Date(),
        translationStatus: 'FAILED',
        errorMessage: message.slice(0, 4000),
        errorDetails: message.slice(0, 8000),
        keepStaging: input.keepStaging,
        stagingPurgedAt: new Date(),
        stagingRowCount: 0,
        report: builder.snapshot() as never,
      },
    });
  }

  /**
   * Delete raw staging rows for retained or failed CNF imports.
   * The NutritionImport audit row stays. Catalog foods stay.
   * Omit importId to purge every CNF import that still has staging.
   */
  async pruneStaging(importId?: string): Promise<CnfPruneResult> {
    const result = await this.core.pruneStaging({
      importId,
      source: 'CNF',
    });
    return {
      imports: result.imports.map((row) => {
        if (row.source !== 'CNF') {
          throw new NutritionIngestionError(
            `Nutrition import ${row.importId} is ${row.source}. This prune command deletes CNF staging rows.`,
          );
        }
        return { ...row, source: 'CNF' };
      }),
      purgedImportCount: result.purgedImportCount,
      purgedRowCount: result.purgedRowCount,
    };
  }

  private coreForEncoding(encoding: CnfEncoding): ReferenceImportCoreService {
    const registry = new ReferenceSourceRegistry();
    registry.register(new UsdaSourceAdapter());
    registry.register(new EncodedCnfSourceAdapter(encoding));
    return new ReferenceImportCoreService(
      this.prisma,
      registry,
      createNutritionWriterRegistry(this.prisma, this.linkedFoods),
    );
  }
}

export function cnfImportPathError(message: string): NutritionIngestionError {
  return new NutritionIngestionError(message);
}

function importRoot(request: CnfBulkImportRequest): string | null {
  if (request.managedRoot !== undefined && request.managedRoot.trim() !== '') {
    return request.managedRoot;
  }
  return readUsdaImportRoot();
}
