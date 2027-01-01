import { Injectable, Logger } from '@nestjs/common';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  NutritionImportRunError,
  NutritionIngestionError,
} from '../nutrition-ingestion.error.js';
import { readNutritionDatasetVersion } from '../pipeline/nutrition-import-core.service.js';
import {
  NutritionImportCoreService,
  type NutritionAcquireDurations,
  type NutritionBulkImportResult,
  type NutritionImportProgress,
  type NutritionImportRecord,
} from '../pipeline/nutrition-import-core.service.js';
import { NutritionImportReportBuilder } from '../pipeline/nutrition-import-report.js';
import { NutritionSourceRegistry } from '../pipeline/nutrition-source-registry.js';
import { extractNutritionZip } from '../nutrition-zip.js';
import { UsdaSourceAdapter } from '../usda-source.adapter.js';
import { readUsdaImportRoot } from '../usda-path.js';
import { readCnfEncoding, type CnfEncoding } from './cnf-encoding.js';
import { discoverCnfDatasetDirectories } from './cnf-files.js';
import { resolveCnfImportPath } from './cnf-path.js';
import { EncodedCnfSourceAdapter } from './cnf-source.adapter.js';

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
  acquireDurations?: NutritionAcquireDurations;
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
    private readonly core: NutritionImportCoreService,
    private readonly linkedFoods?: ConstructorParameters<
      typeof NutritionImportCoreService
    >[2],
  ) {}

  async validateRequest(request: CnfBulkImportRequest): Promise<void> {
    readNutritionDatasetVersion(request.datasetVersion);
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
      onProgress?: (progress: NutritionImportProgress) => void | Promise<void>;
    } = {},
  ): Promise<NutritionBulkImportResult> {
    const encoding = readCnfEncoding(request.encoding);
    const datasetVersion = readNutritionDatasetVersion(request.datasetVersion);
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
      return await core.importFromPath(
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
    } finally {
      await Promise.all(
        temps.map((path) => rm(path, { recursive: true, force: true })),
      );
    }
  }

  async listImports(limit = 10): Promise<NutritionImportRecord[]> {
    const take = Math.min(Math.max(limit, 1), 50);
    const rows = await this.prisma.nutritionImport.findMany({
      where: { source: 'CNF' },
      orderBy: { loadedAt: 'desc' },
      take,
    });
    const records: NutritionImportRecord[] = [];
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
    const latest = await this.prisma.nutritionImport.findFirst({
      where: { source: 'CNF', translationStatus: 'SUCCEEDED' },
      orderBy: { translatedAt: 'desc' },
    });
    const foodCount = await this.prisma.food.count({
      where: { source: 'CNF', deletedAt: null },
    });
    const nutrientCount = await this.prisma.nutrient.count();
    const portionCount = await this.prisma.foodPortion.count({
      where: { food: { source: 'CNF', deletedAt: null } },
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

  async retainedStaging(): Promise<NutritionImportRecord[]> {
    const rows = await this.prisma.nutritionImport.findMany({
      where: { source: 'CNF', stagingPurgedAt: null },
      orderBy: { loadedAt: 'desc' },
    });
    const records: NutritionImportRecord[] = [];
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
    const builder = new NutritionImportReportBuilder();
    builder.setAcquireDurations({
      downloadingMs: input.downloadingMs,
      extractingMs: input.extractingMs,
    });
    builder.markFailed(
      input.extractingMs === null ? 'downloading' : 'extracting',
    );
    const message =
      input.error instanceof Error ? input.error.message : 'CNF import failed.';
    await this.prisma.nutritionImport.create({
      data: {
        source: 'CNF',
        datasetVersion: readNutritionDatasetVersion(input.datasetVersion),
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

  private coreForEncoding(encoding: CnfEncoding): NutritionImportCoreService {
    const registry = new NutritionSourceRegistry();
    registry.register(new UsdaSourceAdapter());
    registry.register(new EncodedCnfSourceAdapter(encoding));
    return new NutritionImportCoreService(
      this.prisma,
      registry,
      this.linkedFoods,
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
