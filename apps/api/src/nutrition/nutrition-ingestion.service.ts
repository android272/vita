import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { createNutritionImportCore } from './create-nutrition-import-core.js';
import {
  ReferenceImportCoreService,
  readReferenceDatasetVersion,
  readReferenceImportId as readCoreNutritionImportId,
  type ReferenceImportRecord,
} from '../reference-data/pipeline/reference-import-core.service.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { nutritionCountsFrom } from './nutrition-source-counts.js';

export type { ReferenceImportRecord };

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

export interface UsdaTranslationResult {
  import: ReferenceImportRecord;
  foodCount: number;
  nutrientCount: number;
  portionCount: number;
}

/**
 * USDA-facing wrapper around the shared reference-data import core.
 * It does not download files, start a job, or expose an HTTP route.
 */
@Injectable()
export class NutritionIngestionService {
  private readonly core: ReferenceImportCoreService;

  constructor(prisma: PrismaService, core?: ReferenceImportCoreService) {
    this.core = core ?? createNutritionImportCore(prisma);
  }

  async getUsdaImport(importId: string): Promise<ReferenceImportRecord> {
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
  ): Promise<ReferenceImportRecord> {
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
    const translated = await this.core.translateImport(importId, {
      includeBranded: options.includeBranded === true,
    });
    return {
      import: translated.import,
      ...nutritionCountsFrom(translated),
    };
  }
}

/** Dataset label stored on ReferenceImport. Rejects blank and control characters. */
export function readUsdaDatasetVersion(value: string): string {
  return readReferenceDatasetVersion(value);
}

/** Import id used by translation, purge, and status. */
export function readNutritionImportId(value: string): string {
  return readCoreNutritionImportId(value);
}
