import { Injectable, Logger } from '@nestjs/common';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import {
  NutritionImportCoreService,
  type NutritionBulkImportResult,
  type NutritionImportProgress,
} from '../pipeline/nutrition-import-core.service.js';
import { NutritionSourceRegistry } from '../pipeline/nutrition-source-registry.js';
import { extractNutritionZip } from '../nutrition-zip.js';
import { UsdaSourceAdapter } from '../usda-source.adapter.js';
import { readCnfEncoding, type CnfEncoding } from './cnf-encoding.js';
import { resolveCnfImportPath } from './cnf-path.js';
import { EncodedCnfSourceAdapter } from './cnf-source.adapter.js';

export interface CnfBulkImportRequest {
  path: string;
  datasetVersion: string;
  keepStaging: boolean;
  encoding?: string;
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

  async importFromPath(
    request: CnfBulkImportRequest,
    hooks: {
      onProgress?: (progress: NutritionImportProgress) => void | Promise<void>;
    } = {},
  ): Promise<NutritionBulkImportResult> {
    const encoding = readCnfEncoding(request.encoding);
    const resolved = await resolveCnfImportPath({
      requestedPath: request.path,
      cwd: process.cwd(),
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
      const core =
        encoding === 'utf-8' ? this.core : this.coreForEncoding(encoding);
      return await core.importFromPath(
        {
          source: 'CNF',
          path: datasetPath,
          datasetVersion: request.datasetVersion,
          keepStaging: request.keepStaging,
          options: { encoding },
        },
        hooks,
      );
    } finally {
      await Promise.all(
        temps.map((path) => rm(path, { recursive: true, force: true })),
      );
    }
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
