import type { CatalogTranslationPlan } from '../catalog-plan.js';
import { BUILTIN_DATA_SOURCE_DESCRIPTORS } from '../../reference-data/data-source.descriptors.js';
import { NUTRITION_IMPORT_ENTITY_TYPES } from '../nutrition-source-counts.js';
import type {
  ReferencePrepareResult,
  ReferenceSourceAdapter,
  ReferenceSourceOptions,
  ReferenceSqlClient,
} from '../../reference-data/pipeline/reference-source-adapter.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import { readCnfEncoding, type CnfEncoding } from './cnf-encoding.js';
import {
  discoverCnfDatasetDirectories,
  readCnfDatasetFiles,
} from './cnf-files.js';
import {
  classifyCnfFailure,
  countCnfSourceRows,
  countCnfStagingRows,
  inspectCnfPreparedFiles,
  inspectCnfTranslation,
} from './cnf-import-report.js';
import { parseCnfFiles, type CnfStagingRows } from './cnf-layout.js';
import { buildCnfTranslationPlan } from './cnf-plan.js';
import { deleteCnfStagingRows, insertCnfStaging } from './cnf-write.js';

export interface CnfSourceOptions extends ReferenceSourceOptions {
  encoding: CnfEncoding;
}

export function cnfSourceOptions(
  options: ReferenceSourceOptions = {},
): CnfSourceOptions {
  const encoding =
    typeof options.encoding === 'string'
      ? readCnfEncoding(options.encoding)
      : 'utf-8';
  return { encoding };
}

/** Canadian Nutrient File adapter. Staging stays in CNF's CSV columns. */
export class CnfSourceAdapter implements ReferenceSourceAdapter<CatalogTranslationPlan> {
  readonly sourceCode = 'CNF' as const;
  readonly catalogSource = 'CNF' as const;
  readonly sourceDescriptor = BUILTIN_DATA_SOURCE_DESCRIPTORS[1]!;
  readonly domain = 'nutrition';
  readonly displayName = 'CNF';
  readonly entityTypes = NUTRITION_IMPORT_ENTITY_TYPES;
  readonly transformationVersion = 'cnf-1';

  discoverDirectories(path: string): Promise<string[]> {
    return discoverCnfDatasetDirectories(path);
  }

  async readFiles(directory: string): Promise<Record<string, string>> {
    return readCnfDatasetFiles(directory, 'utf-8');
  }

  prepareFiles(
    _directory: string,
    files: unknown,
    _options: ReferenceSourceOptions,
  ): ReferencePrepareResult {
    return { files: asCnfFiles(files) };
  }

  parseFiles(files: unknown): CnfStagingRows {
    return parseCnfFiles(asCnfFiles(files));
  }

  insertStaging(
    db: ReferenceSqlClient,
    importId: string,
    rows: unknown,
  ): Promise<void> {
    return insertCnfStaging(db, importId, asCnfStagingRows(rows));
  }

  deleteStaging(db: ReferenceSqlClient, importId: string): Promise<number> {
    return deleteCnfStagingRows(db, importId);
  }

  async readStaging(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<CnfStagingRows> {
    const [
      foods,
      foodGroups,
      nutrients,
      nutrientAmounts,
      measureWeights,
      measureTypes,
      measureNames,
    ] = await Promise.all([
      db.cnfFood.findMany({ where: { importId } }),
      db.cnfFoodGroup.findMany({ where: { importId } }),
      db.cnfNutrient.findMany({ where: { importId } }),
      db.cnfNutrientAmount.findMany({ where: { importId } }),
      db.cnfMeasureWeightConversion.findMany({ where: { importId } }),
      db.cnfMeasureType.findMany({ where: { importId } }),
      db.cnfMeasureName.findMany({ where: { importId } }),
    ]);
    return {
      foods,
      foodGroups,
      nutrients,
      nutrientAmounts,
      measureWeights,
      measureTypes,
      measureNames,
    };
  }

  translate(staging: unknown) {
    return buildCnfTranslationPlan(asCnfStagingRows(staging));
  }

  countSourceRows(files: unknown) {
    return countCnfSourceRows(files);
  }

  countStagingRows(rows: unknown) {
    return countCnfStagingRows(asCnfStagingRows(rows));
  }

  inspectPrepared() {
    return inspectCnfPreparedFiles();
  }

  inspectTranslation(staging: unknown) {
    return inspectCnfTranslation(asCnfStagingRows(staging));
  }

  classifyFailure(error: unknown) {
    return classifyCnfFailure(error);
  }
}

/**
 * Adapter that decodes CNF files with an explicit encoding.
 * The default adapter reads UTF-8. The CLI uses this when --encoding is set.
 */
export class EncodedCnfSourceAdapter extends CnfSourceAdapter {
  constructor(private readonly encoding: CnfEncoding) {
    super();
  }

  override async readFiles(directory: string): Promise<Record<string, string>> {
    return readCnfDatasetFiles(directory, this.encoding);
  }
}

function asCnfFiles(files: unknown): Record<string, string> {
  if (typeof files !== 'object' || files === null || Array.isArray(files)) {
    throw new NutritionIngestionError('CNF import files must be an object.');
  }
  const record = files as Record<string, unknown>;
  const parsed: Record<string, string> = {};
  for (const [name, value] of Object.entries(record)) {
    if (typeof value !== 'string') {
      throw new NutritionIngestionError(`CNF file "${name}" must be text.`);
    }
    parsed[name] = value;
  }
  return parsed;
}

function asCnfStagingRows(rows: unknown): CnfStagingRows {
  if (typeof rows !== 'object' || rows === null) {
    throw new NutritionIngestionError('CNF staging rows are missing.');
  }
  return rows as CnfStagingRows;
}
