import { Injectable } from '@nestjs/common';
import type { NutritionImportReport, NutritionImportSource } from '@vita/types';
import { PrismaService } from '../prisma/prisma.service.js';
import { createNutritionImportCore } from './create-nutrition-import-core.js';
import {
  NutritionImportCoreService,
  readNutritionDatasetVersion,
  readNutritionImportId as readCoreNutritionImportId,
} from './pipeline/nutrition-import-core.service.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';

export interface LoadUsdaStagingInput {
  /** Dataset label recorded on the import, such as "FoodData Central December 2025". */
  datasetVersion: string;
  /**
   * USDA CSV file names to file text. Required names are food.csv,
   * nutrient.csv, food_nutrient.csv, food_portion.csv, measure_unit.csv,
   * and food_category.csv. branded_food.csv is optional.
   */
  files: Readonly<Record<string, string>>;
  /**
   * Default false. Recorded on the import so a later bulk import can leave
   * staging in place after a failure when the operator asked to inspect it.
   */
  keepStaging?: boolean;
}

export interface TranslateUsdaOptions {
  /** Default false. Branded foods in staging are written only when this is true. */
  includeBranded?: boolean;
}

export interface NutritionImportRecord {
  id: string;
  source: NutritionImportSource;
  datasetVersion: string;
  loadedAt: Date;
  translationStatus: 'LOADING' | 'LOADED' | 'SUCCEEDED' | 'FAILED';
  translatedAt: Date | null;
  errorMessage: string | null;
  errorDetails: string | null;
  /** Null while raw staging rows for this import are still stored. */
  stagingPurgedAt: Date | null;
  /** Catalog rows from the last successful translation. Null until then. */
  foodCount: number | null;
  nutrientCount: number | null;
  portionCount: number | null;
  /** Staging rows removed when `stagingPurgedAt` was set. Null until a purge. */
  stagingRowCount: number | null;
  report: NutritionImportReport | null;
  resumable: boolean;
  checkpointPhase: string | null;
  checkpointOrdinal: number | null;
  resumeExpiresAt: Date | null;
}

export interface UsdaTranslationResult {
  import: NutritionImportRecord;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
}

/**
 * USDA-facing wrapper around the shared nutrition import core.
 * It does not download files, start a job, or expose an HTTP route.
 */
@Injectable()
export class NutritionIngestionService {
  private readonly core: NutritionImportCoreService;

  constructor(prisma: PrismaService, core?: NutritionImportCoreService) {
    this.core = core ?? createNutritionImportCore(prisma);
  }

  async getUsdaImport(importId: string): Promise<NutritionImportRecord> {
    const record = await this.core.getImport(importId);
    if (record.source !== 'USDA_FDC') {
      throw new NutritionIngestionError(
        `Nutrition import ${record.id} is ${record.source}. The USDA translator cannot read it.`,
      );
    }
    return record;
  }

  async loadUsdaStaging(
    input: LoadUsdaStagingInput,
  ): Promise<NutritionImportRecord> {
    return this.core.loadStaging({
      source: 'USDA_FDC',
      datasetVersion: input.datasetVersion,
      files: input.files,
      keepStaging: input.keepStaging,
    });
  }

  /**
   * Translate an import that is already in staging.
   * The CSV files are not read again. A failed plan writes no catalog rows.
   * Nutrient definitions are written first. Foods are then written in bounded
   * groups, each group in its own transaction with that group's nutrients and
   * portions. The import is marked SUCCEEDED only after every group is written.
   * Running it again updates the same foods, nutrients, and portions.
   */
  async translateUsdaImport(
    importId: string,
    options: TranslateUsdaOptions = {},
  ): Promise<UsdaTranslationResult> {
    const existing = await this.core.getImport(importId);
    if (existing.source !== 'USDA_FDC') {
      throw new NutritionIngestionError(
        `Nutrition import ${existing.id} is ${existing.source}. The USDA translator cannot read it.`,
      );
    }
    return this.core.translateImport(importId, {
      includeBranded: options.includeBranded === true,
    });
  }
}

/** Dataset label stored on NutritionImport. Rejects blank and control characters. */
export function readUsdaDatasetVersion(value: string): string {
  return readNutritionDatasetVersion(value);
}

/** Import id used by translation, purge, and status. */
export function readNutritionImportId(value: string): string {
  return readCoreNutritionImportId(value);
}
