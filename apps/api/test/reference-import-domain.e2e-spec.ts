import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { DomainWriterRegistry } from '../src/reference-data/pipeline/domain-writer-registry.js';
import type {
  DomainBatchWriteResult,
  DomainImportContext,
  DomainTranslationWriter,
  DomainWriterState,
} from '../src/reference-data/pipeline/domain-translation-writer.js';
import { ReferenceImportCoreService } from '../src/reference-data/pipeline/reference-import-core.service.js';
import { ReferenceSourceRegistry } from '../src/reference-data/pipeline/reference-source-registry.js';
import type {
  ReferenceIndependentBatch,
  ReferencePrepareResult,
  ReferenceSourceAdapter,
  ReferenceSqlClient,
} from '../src/reference-data/pipeline/reference-source-adapter.js';
import {
  emptyInspection,
  sampleFromSourceId,
} from '../src/reference-data/pipeline/reference-import-report.js';
import { withReferenceStagingLoadLock } from '../src/reference-data/pipeline/reference-import-lock.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the reference import tests.',
  );
}

interface HerbPlan {
  records: Array<{ sourceId: string; name: string }>;
}

interface HerbWriterState {
  observed: number;
}

class HerbWriter implements DomainTranslationWriter<HerbPlan> {
  readonly domain = 'herb-test';
  readonly written: string[] = [];

  createState(): HerbWriterState {
    return { observed: 0 };
  }

  observePlan(plan: HerbPlan, state: DomainWriterState): void {
    (state as HerbWriterState).observed += plan.records.length;
  }

  splitBatches(plan: HerbPlan): HerbPlan[] {
    return plan.records.map((record) => ({ records: [record] }));
  }

  planSize(plan: HerbPlan): number {
    return plan.records.length;
  }

  summarizeImport(state: DomainWriterState): {
    entityCounts: Record<string, number>;
    totalImportedCount: number;
  } {
    const observed = (state as HerbWriterState).observed;
    return {
      entityCounts: { herbs: observed },
      totalImportedCount: observed,
    };
  }

  async writeBatch(
    _tx: unknown,
    _context: DomainImportContext,
    plan: HerbPlan,
  ): Promise<DomainBatchWriteResult> {
    for (const record of plan.records) {
      this.written.push(record.sourceId);
    }
    return {
      imported: { herbs: plan.records.length },
      updated: {},
      processedRows: plan.records.length,
      entityCounts: { herbs: plan.records.length },
    };
  }
}

abstract class HerbAdapterBase implements ReferenceSourceAdapter<HerbPlan> {
  abstract readonly sourceCode: string;
  abstract readonly importMode: 'relational' | 'independent';
  readonly domain = 'herb-test';
  readonly displayName = 'Herb test';
  readonly entityTypes = ['herbs'];
  readonly transformationVersion = 'herb-test-1';
  readonly sourceDescriptor = {
    code: 'HERB_TEST',
    domain: 'herb-test',
    displayName: 'Herb test',
    attributionText: 'Herb test',
    redistributionPolicy: 'unknown' as const,
    defaultPriority: 90,
  };

  async discoverDirectories(path: string): Promise<string[]> {
    return [path];
  }

  async readFiles(directory: string): Promise<{ json: string }> {
    const { readFile } = await import('node:fs/promises');
    return { json: await readFile(join(directory, 'herbs.json'), 'utf8') };
  }

  prepareFiles(_directory: string, files: unknown): ReferencePrepareResult {
    return { files };
  }

  parseFiles(files: unknown): HerbPlan {
    const record = files as { json: string };
    return JSON.parse(record.json) as HerbPlan;
  }

  async insertStaging(
    db: ReferenceSqlClient,
    importId: string,
    rows: unknown,
  ): Promise<void> {
    const plan = rows as HerbPlan;
    for (const record of plan.records) {
      await db.$executeRaw`
        INSERT INTO "HerbTestStaging" ("importId", "sourceId", name)
        VALUES (${importId}::uuid, ${record.sourceId}, ${record.name})
      `;
    }
  }

  async deleteStaging(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<number> {
    return db.$executeRaw`
      DELETE FROM "HerbTestStaging" WHERE "importId" = ${importId}::uuid
    `;
  }

  async readStaging(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<HerbPlan> {
    const records = await db.$queryRaw<
      Array<{ sourceId: string; name: string }>
    >`
      SELECT "sourceId", name FROM "HerbTestStaging"
      WHERE "importId" = ${importId}::uuid
      ORDER BY "sourceId"
    `;
    return { records };
  }

  translate(staging: unknown): HerbPlan {
    return staging as HerbPlan;
  }

  countSourceRows(files: unknown): Record<string, number> {
    return { herbs: this.parseFiles(files).records.length };
  }

  countStagingRows(rows: unknown): Record<string, number> {
    return { herbs: (rows as HerbPlan).records.length };
  }

  inspectPrepared(): ReturnType<typeof emptyInspection> {
    return emptyInspection();
  }

  inspectTranslation(): ReturnType<typeof emptyInspection> {
    return emptyInspection();
  }

  classifyFailure(error: unknown) {
    const message = error instanceof Error ? error.message : '';
    return {
      entityType: 'herbs',
      reason: 'invalid_value',
      sample: sampleFromSourceId(null, 'herbs.json', 1),
      ...(message === '' ? {} : {}),
    };
  }

  async listInputFiles(directory: string) {
    return [{ name: 'herbs.json', path: join(directory, 'herbs.json') }];
  }
}

class RelationalHerbAdapter extends HerbAdapterBase {
  readonly sourceCode = 'HERB_REL';
  readonly importMode = 'relational' as const;
  override readonly sourceDescriptor = {
    ...superDescriptor('HERB_REL'),
  };

  async loadLookups(): Promise<Record<string, never>> {
    return {};
  }

  async countStagingGroups(
    db: ReferenceSqlClient,
    importId: string,
  ): Promise<number> {
    const rows = await db.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count FROM "HerbTestStaging"
      WHERE "importId" = ${importId}::uuid
    `;
    return Number(rows[0]?.count ?? 0);
  }

  async readStagingGroup(
    db: ReferenceSqlClient,
    importId: string,
    offset: number,
    limit: number,
  ): Promise<HerbPlan> {
    const records = await db.$queryRaw<
      Array<{ sourceId: string; name: string }>
    >`
      SELECT "sourceId", name FROM "HerbTestStaging"
      WHERE "importId" = ${importId}::uuid
      ORDER BY "sourceId"
      OFFSET ${offset} LIMIT ${limit}
    `;
    return { records };
  }

  translateGroup(group: unknown): HerbPlan {
    return group as HerbPlan;
  }

  async stageFromDirectory(
    db: ReferenceSqlClient,
    importId: string,
    directory: string,
  ) {
    const files = await this.readFiles(directory);
    const rows = this.parseFiles(files);
    await this.insertStaging(db, importId, rows);
    return {
      processedRows: rows.records.length,
      processedBytes: 0,
      totalBytes: null,
    };
  }
}

class IndependentHerbAdapter extends HerbAdapterBase {
  readonly sourceCode = 'HERB_IND';
  readonly importMode = 'independent' as const;
  override readonly sourceDescriptor = superDescriptor('HERB_IND');

  async *streamIndependentBatches(
    directory: string,
  ): AsyncIterable<ReferenceIndependentBatch> {
    const plan = this.parseFiles(await this.readFiles(directory));
    yield {
      batchId: 'all',
      rows: plan,
      counters: {
        processedRows: plan.records.length,
        processedBytes: 0,
        totalBytes: null,
      },
    };
  }

  async stageIndependentBatch(
    db: ReferenceSqlClient,
    importId: string,
    batch: ReferenceIndependentBatch,
  ): Promise<void> {
    await this.insertStaging(db, importId, batch.rows);
  }

  translateIndependentBatch(batch: ReferenceIndependentBatch): HerbPlan {
    return batch.rows as HerbPlan;
  }
}

function superDescriptor(code: string) {
  return {
    code,
    domain: 'herb-test',
    displayName: code,
    attributionText: code,
    redistributionPolicy: 'unknown' as const,
    defaultPriority: 90,
  };
}

describe('domain-neutral reference import core', () => {
  let prisma: PrismaService;
  const temps: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    await prisma.$executeRaw`
      CREATE TABLE IF NOT EXISTS "HerbTestStaging" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "importId" uuid NOT NULL,
        "sourceId" text NOT NULL,
        name text NOT NULL
      )
    `;
  });

  afterAll(async () => {
    if (prisma !== undefined) {
      await prisma.$executeRaw`DROP TABLE IF EXISTS "HerbTestStaging"`;
      await prisma.referenceImport.deleteMany({
        where: { domain: 'herb-test' },
      });
      await prisma.$disconnect();
    }
    await Promise.all(
      temps.map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('runs relational and independent non-food adapters through the same core', async () => {
    const writer = new HerbWriter();
    const writers = new DomainWriterRegistry();
    writers.register(writer);
    const registry = new ReferenceSourceRegistry();
    registry.register(new RelationalHerbAdapter());
    registry.register(new IndependentHerbAdapter());
    const core = new ReferenceImportCoreService(prisma, registry, writers);

    const relationalDir = await writeHerbs(temps, [
      { sourceId: 'lavandula', name: 'Lavender' },
    ]);
    const relational = await core.importFromPath({
      source: 'HERB_REL',
      path: relationalDir,
      datasetVersion: 'Herb relational',
      keepStaging: false,
    });
    expect(relational.datasets[0]?.totalImportedCount).toBe(1);
    expect(relational.datasets[0]?.entityCounts.herbs).toBe(1);
    expect(writer.written).toContain('lavandula');
    expect(
      await stagingCount(prisma, relational.datasets[0]?.importId ?? ''),
    ).toBe(0);

    const independentDir = await writeHerbs(temps, [
      { sourceId: 'mentha', name: 'Mint' },
    ]);
    const independent = await core.importFromPath({
      source: 'HERB_IND',
      path: independentDir,
      datasetVersion: 'Herb independent',
      keepStaging: false,
    });
    expect(independent.datasets[0]?.totalImportedCount).toBe(1);
    expect(independent.datasets[0]?.entityCounts.herbs).toBe(1);
    expect(writer.written).toContain('mentha');
  });

  it('resumes a failed non-food import from the original files', async () => {
    const writer = new HerbWriter();
    const writers = new DomainWriterRegistry();
    writers.register(writer);
    const registry = new ReferenceSourceRegistry();
    const adapter = new RelationalHerbAdapter();
    let failOnce = true;
    adapter.translateGroup = (group: unknown) => {
      if (failOnce) {
        failOnce = false;
        throw new Error('herb translation failed once');
      }
      return group as HerbPlan;
    };
    registry.register(adapter);
    const core = new ReferenceImportCoreService(prisma, registry, writers);
    const directory = await writeHerbs(temps, [
      { sourceId: 'resume-herb', name: 'Resume' },
    ]);
    await expect(
      core.importFromPath({
        source: 'HERB_REL',
        path: directory,
        datasetVersion: 'Herb resume',
        keepStaging: false,
      }),
    ).rejects.toThrow(/herb translation failed once/);
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { sourceCode: 'HERB_REL', datasetVersion: 'Herb resume' },
    });
    const resumed = await core.resumeFromPath({
      importId: failed.id,
      path: directory,
      source: 'HERB_REL',
    });
    expect(resumed.datasets[0]?.totalImportedCount).toBe(1);
    expect(writer.written).toContain('resume-herb');
  });

  it('records a failed non-food import and purges staging by default', async () => {
    const writer = new HerbWriter();
    const writers = new DomainWriterRegistry();
    writers.register(writer);
    const registry = new ReferenceSourceRegistry();
    const adapter = new RelationalHerbAdapter();
    adapter.translateGroup = () => {
      throw new Error('herb translation failed');
    };
    registry.register(adapter);
    const core = new ReferenceImportCoreService(prisma, registry, writers);
    const directory = await writeHerbs(temps, [
      { sourceId: 'broken', name: 'Broken' },
    ]);
    await expect(
      core.importFromPath({
        source: 'HERB_REL',
        path: directory,
        datasetVersion: 'Herb failure',
        keepStaging: false,
      }),
    ).rejects.toThrow(/herb translation failed/);
    const failed = await prisma.referenceImport.findFirstOrThrow({
      where: { sourceCode: 'HERB_REL', datasetVersion: 'Herb failure' },
    });
    expect(failed.translationStatus).toBe('FAILED');
    expect(failed.stagingPurgedAt).not.toBeNull();
  });

  it('prunes expired staging for every adapter and leaves a locked import alone', async () => {
    const writer = new HerbWriter();
    const writers = new DomainWriterRegistry();
    writers.register(writer);
    const registry = new ReferenceSourceRegistry();
    registry.register(new RelationalHerbAdapter());
    const core = new ReferenceImportCoreService(prisma, registry, writers);

    const expired = await prisma.referenceImport.create({
      data: {
        sourceCode: 'HERB_REL',
        domain: 'herb-test',
        datasetVersion: 'expired herbs',
        loadedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        translationStatus: 'SUCCEEDED',
        transformationVersion: 'herb-test-1',
        licenseSnapshot: {
          licenseName: null,
          licenseUrl: null,
          extraLicenseName: null,
          extraLicenseUrl: null,
          attributionText: 'Herb test',
          redistributionPolicy: 'unknown',
        },
        keepStaging: true,
      },
    });
    await prisma.$executeRaw`
      INSERT INTO "HerbTestStaging" ("importId", "sourceId", name)
      VALUES (${expired.id}::uuid, 'old', 'Old')
    `;

    const active = await prisma.referenceImport.create({
      data: {
        sourceCode: 'HERB_REL',
        domain: 'herb-test',
        datasetVersion: 'active herbs',
        loadedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        translationStatus: 'LOADING',
        transformationVersion: 'herb-test-1',
        licenseSnapshot: {
          licenseName: null,
          licenseUrl: null,
          extraLicenseName: null,
          extraLicenseUrl: null,
          attributionText: 'Herb test',
          redistributionPolicy: 'unknown',
        },
      },
    });
    await prisma.$executeRaw`
      INSERT INTO "HerbTestStaging" ("importId", "sourceId", name)
      VALUES (${active.id}::uuid, 'live', 'Live')
    `;

    await withReferenceStagingLoadLock(active.id, async () => {
      const pruned = await core.pruneExpiredStaging();
      expect(pruned.imports.some((row) => row.importId === expired.id)).toBe(
        true,
      );
      expect(await stagingCount(prisma, expired.id)).toBe(0);
      expect(await stagingCount(prisma, active.id)).toBe(1);
    });
  });
});

async function writeHerbs(
  temps: string[],
  records: Array<{ sourceId: string; name: string }>,
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vita-herb-'));
  temps.push(directory);
  await writeFile(join(directory, 'herbs.json'), JSON.stringify({ records }));
  return directory;
}

async function stagingCount(
  prisma: PrismaService,
  importId: string,
): Promise<number> {
  const rows = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM "HerbTestStaging"
    WHERE "importId" = ${importId}::uuid
  `;
  return Number(rows[0]?.count ?? 0);
}
