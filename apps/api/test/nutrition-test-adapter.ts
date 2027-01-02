import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CatalogTranslationPlan } from '../src/nutrition/catalog-plan.js';
import { NutritionIngestionError } from '../src/nutrition/nutrition-ingestion.error.js';
import type {
  ReferencePrepareResult,
  ReferenceSourceAdapter,
  ReferenceSourceOptions,
  ReferenceSqlClient,
} from '../src/reference-data/pipeline/reference-source-adapter.js';
import {
  emptyInspection,
  sampleFromSourceId,
} from '../src/reference-data/pipeline/reference-import-report.js';
import { emptyNutritionSourceCounts } from '../src/nutrition/nutrition-source-counts.js';

export const TEST_ADAPTER_SOURCE = 'OPEN_FOOD_FACTS' as const;
export const TEST_STAGING_TABLE = 'NutritionTestStaging';

interface TestFoodFile {
  foods: TestFoodRow[];
}

interface TestFoodRow {
  sourceId: string;
  name: string;
  amount: string;
  failLoad?: boolean;
  failTranslation?: boolean;
}

interface TestStagingRow {
  sourceId: string;
  name: string;
  amount: string;
  failTranslation: boolean;
}

/**
 * Test-only adapter. It is not registered in production.
 * Staging lives in NutritionTestStaging, created by the database tests.
 */
export class NutritionTestAdapter implements ReferenceSourceAdapter {
  readonly sourceCode = TEST_ADAPTER_SOURCE;
  readonly catalogSource = TEST_ADAPTER_SOURCE;
  readonly sourceDescriptor = {
    code: TEST_ADAPTER_SOURCE,
    domain: 'nutrition',
    displayName: 'Test CNF',
    attributionText: 'Test CNF',
    redistributionPolicy: 'unknown' as const,
    defaultPriority: 30,
  };
  readonly domain = 'nutrition';
  readonly displayName = 'Test CNF';
  readonly entityTypes = [
    'foods',
    'nutrientDefinitions',
    'foodNutrients',
    'portions',
    'referenceData',
  ];
  readonly transformationVersion = 'test-1';

  async discoverDirectories(path: string): Promise<string[]> {
    const entries = await readdir(path);
    if (entries.includes('foods.json')) {
      return [path];
    }
    throw new NutritionIngestionError(
      `No Test CNF foods.json was found in ${path}.`,
    );
  }

  async readFiles(directory: string): Promise<{ foodsJson: string }> {
    return { foodsJson: await readFile(join(directory, 'foods.json'), 'utf8') };
  }

  prepareFiles(
    _directory: string,
    files: unknown,
    _options: ReferenceSourceOptions,
  ): ReferencePrepareResult {
    return { files };
  }

  parseFiles(files: unknown): TestFoodFile {
    if (
      typeof files !== 'object' ||
      files === null ||
      !('foodsJson' in files) ||
      typeof files.foodsJson !== 'string'
    ) {
      throw new NutritionIngestionError('Test CNF foods.json is required.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(files.foodsJson) as unknown;
    } catch {
      throw new NutritionIngestionError(
        'Test CNF foods.json is not valid JSON.',
      );
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('foods' in parsed) ||
      !Array.isArray(parsed.foods)
    ) {
      throw new NutritionIngestionError(
        'Test CNF foods.json must contain a foods array.',
      );
    }
    return { foods: parsed.foods.map(readFoodRow) };
  }

  async insertStaging(
    db: ReferenceSqlClient,
    importId: string,
    rows: unknown,
  ): Promise<void> {
    const parsed = asFoodFile(rows);
    for (const food of parsed.foods) {
      if (food.failLoad === true) {
        throw new NutritionIngestionError(
          `Test CNF staging load failed for ${food.sourceId}.`,
        );
      }
      await db.$executeRaw`
        INSERT INTO "NutritionTestStaging" ("importId", "sourceId", name, amount, "failTranslation")
        VALUES (${importId}::uuid, ${food.sourceId}, ${food.name}, ${food.amount}, ${food.failTranslation === true})
      `;
    }
  }

  async deleteStaging(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<number> {
    return db.$executeRaw`
      DELETE FROM "NutritionTestStaging"
      WHERE "importId" = ${importId}::uuid
    `;
  }

  async readStaging(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<TestStagingRow[]> {
    return db.$queryRaw<TestStagingRow[]>`
      SELECT "sourceId", name, amount, "failTranslation"
      FROM "NutritionTestStaging"
      WHERE "importId" = ${importId}::uuid
      ORDER BY "sourceId"
    `;
  }

  translate(
    staging: unknown,
    _options: ReferenceSourceOptions,
  ): CatalogTranslationPlan {
    if (!Array.isArray(staging)) {
      throw new NutritionIngestionError('Test CNF staging rows are missing.');
    }
    const rows = staging as TestStagingRow[];
    if (rows.some((row) => row.failTranslation)) {
      throw new NutritionIngestionError(
        'Test CNF translation failed for a staged food.',
      );
    }
    return {
      source: TEST_ADAPTER_SOURCE,
      nutrients: [
        {
          code: 'protein',
          name: 'Protein',
          unit: 'g',
          displayTier: 'core',
          parentCode: null,
          displayOrder: 2,
          legacyCodes: [],
        },
      ],
      foods: rows.map((row) => ({
        sourceId: row.sourceId,
        name: row.name,
        category: null,
        brand: null,
        identifiers: [
          {
            sourceLocalKey: 'source_id',
            scheme: 'gtin',
            value: row.sourceId,
          },
        ],
        nutrients: [{ code: 'protein', amountPer100g: row.amount }],
        portions: [
          {
            position: 1,
            description: '100 g',
            gramWeight: '100',
            volumeAmount: null,
            volumeUnit: null,
          },
        ],
      })),
    };
  }

  countSourceRows(files: unknown) {
    const counts = emptyNutritionSourceCounts();
    const parsed = this.parseFiles(files);
    counts.foods = parsed.foods.length;
    counts.nutrientDefinitions = parsed.foods.length === 0 ? 0 : 1;
    counts.foodNutrients = parsed.foods.length;
    counts.portions = parsed.foods.length;
    return counts;
  }

  countStagingRows(rows: unknown) {
    const counts = emptyNutritionSourceCounts();
    if (!Array.isArray(rows)) {
      return counts;
    }
    counts.foods = rows.length;
    counts.nutrientDefinitions = rows.length === 0 ? 0 : 1;
    counts.foodNutrients = rows.length;
    counts.portions = rows.length;
    return counts;
  }

  inspectPrepared() {
    return emptyInspection();
  }

  inspectTranslation() {
    return emptyInspection();
  }

  async listInputFiles(
    directory: string,
  ): Promise<Array<{ name: string; path: string }>> {
    return [{ name: 'foods.json', path: join(directory, 'foods.json') }];
  }

  classifyFailure(error: unknown) {
    const message = error instanceof Error ? error.message : '';
    const idMatch = message.match(/for ([A-Za-z0-9._:-]+)/);
    return {
      entityType: 'foods' as const,
      reason: 'invalid_value',
      sample: sampleFromSourceId(idMatch?.[1] ?? null, 'foods.json', 1),
    };
  }
}

export async function ensureTestStagingTable(
  db: ReferenceSqlClient,
): Promise<void> {
  await db.$executeRaw`
    CREATE TABLE IF NOT EXISTS "NutritionTestStaging" (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "importId" uuid NOT NULL,
      "sourceId" text NOT NULL,
      name text NOT NULL,
      amount text NOT NULL,
      "failTranslation" boolean NOT NULL DEFAULT false
    )
  `;
}

export async function dropTestStagingTable(
  db: ReferenceSqlClient,
): Promise<void> {
  await db.$executeRaw`DROP TABLE IF EXISTS "NutritionTestStaging"`;
}

export async function testStagingCount(
  db: ReferenceSqlClient,
  importId: string,
): Promise<number> {
  const rows = await db.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count
    FROM "NutritionTestStaging"
    WHERE "importId" = ${importId}::uuid
  `;
  return Number(rows[0]?.count ?? 0);
}

function readFoodRow(value: unknown): TestFoodRow {
  if (typeof value !== 'object' || value === null) {
    throw new NutritionIngestionError('Test CNF food row must be an object.');
  }
  const row = value as Record<string, unknown>;
  if (typeof row.sourceId !== 'string' || typeof row.name !== 'string') {
    throw new NutritionIngestionError(
      'Test CNF food row needs sourceId and name.',
    );
  }
  if (typeof row.amount !== 'string') {
    throw new NutritionIngestionError('Test CNF food row needs amount.');
  }
  return {
    sourceId: row.sourceId,
    name: row.name,
    amount: row.amount,
    failLoad: row.failLoad === true,
    failTranslation: row.failTranslation === true,
  };
}

function asFoodFile(rows: unknown): TestFoodFile {
  if (
    typeof rows !== 'object' ||
    rows === null ||
    !('foods' in rows) ||
    !Array.isArray(rows.foods)
  ) {
    throw new NutritionIngestionError('Test CNF staging rows are missing.');
  }
  return rows as TestFoodFile;
}
