import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { UsdaAcquireService } from './usda-acquire.service.js';
import type { UsdaBulkImportResult } from './usda-bulk-import.service.js';
import {
  downloadCompleteUsdaZip,
  FileUsdaDownloadFetcher,
  type UsdaDownloadFetcher,
} from './usda-download.js';
import { writeStoredZip } from './usda-zip-write.js';
import { usdaFixtureFiles } from './usda-fixture.js';

const created: string[] = [];

describe('USDA acquire', () => {
  afterEach(async () => {
    await Promise.all(
      created
        .splice(0)
        .map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('imports sequentially and cleans temp files after success', async () => {
    const fixtureZip = await writeFixtureZip();
    const order: string[] = [];
    const workDirs: string[] = [];
    const service = new UsdaAcquireService(
      {
        importFromPath: async (request: { path: string }) => {
          order.push(request.path);
          return successResult();
        },
      } as never,
      new FileUsdaDownloadFetcher({
        'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-10-29.zip':
          fixtureZip,
        'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip':
          fixtureZip,
      }),
    );

    for (const datasetId of ['foundation', 'sr_legacy'] as const) {
      const workDir = await mkdtemp(join(tmpdir(), 'vita-acquire-'));
      created.push(workDir);
      workDirs.push(workDir);
      await service.acquire({
        source: 'download',
        datasetId,
        datasetVersion: datasetId,
        downloadUrl:
          datasetId === 'foundation'
            ? 'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-10-29.zip'
            : 'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip',
        zipPath: null,
        workDir,
        includeBranded: false,
        keepStaging: false,
      });
    }

    expect(order).toHaveLength(2);
    expect(order[0]).toContain(workDirs[0] ?? '');
    expect(order[1]).toContain(workDirs[1] ?? '');
    await expect(access(workDirs[0] ?? '')).rejects.toThrow();
    await expect(access(workDirs[1] ?? '')).rejects.toThrow();
  });

  it('reports clean stage labels and percents without temp paths', async () => {
    const fixtureZip = await writeFixtureZip();
    const workDir = await mkdtemp(join(tmpdir(), 'vita-acquire-'));
    created.push(workDir);
    const progress: Array<{
      phase: string;
      progressPercent: number;
      stageLabel: string;
      message: string;
    }> = [];
    const service = new UsdaAcquireService(
      {
        importFromPath: async (
          _request: unknown,
          hooks?: {
            onProgress?: (progress: {
              phase: string;
              message: string;
              datasetIndex: number;
              datasetCount: number;
              importId: string | null;
              progressPercent: number;
              stageLabel: string;
            }) => Promise<void>;
          },
        ) => {
          await hooks?.onProgress?.({
            phase: 'read',
            message: 'Reading source files',
            datasetIndex: 1,
            datasetCount: 1,
            importId: null,
            progressPercent: 40,
            stageLabel: 'Reading source files',
          });
          await hooks?.onProgress?.({
            phase: 'translate',
            message: 'Importing foods and nutrients',
            datasetIndex: 1,
            datasetCount: 1,
            importId: '11111111-1111-4111-8111-111111111111',
            progressPercent: 75,
            stageLabel: 'Importing foods and nutrients',
          });
          return successResult();
        },
      } as never,
      new FileUsdaDownloadFetcher({
        'https://example.test/foundation.zip': fixtureZip,
      }),
    );

    await service.acquire(
      {
        source: 'download',
        datasetId: 'foundation',
        datasetVersion: 'fixture',
        downloadUrl: 'https://example.test/foundation.zip',
        zipPath: null,
        workDir,
        includeBranded: false,
        keepStaging: false,
      },
      {
        onProgress: (entry) => {
          progress.push(entry);
        },
      },
    );

    expect(progress.map((entry) => entry.stageLabel)).toEqual(
      expect.arrayContaining([
        'Downloading archive',
        'Extracting files',
        'Reading source files',
        'Importing foods and nutrients',
        'Completed',
      ]),
    );
    expect(progress[0]?.progressPercent).toBe(5);
    expect(progress.at(-1)).toMatchObject({
      phase: 'completed',
      progressPercent: 100,
      stageLabel: 'Completed',
    });
    for (const entry of progress) {
      expect(entry.message).not.toContain('/tmp/');
      expect(entry.stageLabel).not.toContain('/tmp/');
      expect(entry.message).not.toMatch(/\d+\s*bytes/);
      expect(entry.progressPercent).toBeGreaterThanOrEqual(0);
      expect(entry.progressPercent).toBeLessThanOrEqual(100);
    }
  });

  it('preserves last progress and a clean error when acquire fails', async () => {
    const fixtureZip = await writeFixtureZip();
    const workDir = await mkdtemp(join(tmpdir(), 'vita-acquire-'));
    created.push(workDir);
    const progress: Array<{
      phase: string;
      progressPercent: number;
      stageLabel: string;
      message: string;
    }> = [];
    const service = new UsdaAcquireService(
      {
        importFromPath: async () => {
          throw new Error(
            `USDA import of ${workDir}/extracted failed: translation failed`,
          );
        },
      } as never,
      new FileUsdaDownloadFetcher({
        'https://example.test/foundation.zip': fixtureZip,
      }),
    );

    await expect(
      service.acquire(
        {
          source: 'download',
          datasetId: 'foundation',
          datasetVersion: 'fixture',
          downloadUrl: 'https://example.test/foundation.zip',
          zipPath: null,
          workDir,
          includeBranded: false,
          keepStaging: false,
        },
        {
          onProgress: (entry) => {
            progress.push(entry);
          },
        },
      ),
    ).rejects.toThrow(/translation failed/);

    const failed = progress.at(-1);
    expect(failed).toMatchObject({
      phase: 'failed',
      stageLabel: 'Failed',
      message: 'translation failed',
    });
    expect(failed?.progressPercent).toBeGreaterThanOrEqual(30);
    expect(failed?.message).not.toContain('/tmp/');
    expect(failed?.message).not.toContain(workDir);
  });

  it('cleans temp files after a failed import', async () => {
    const fixtureZip = await writeFixtureZip();
    const workDir = await mkdtemp(join(tmpdir(), 'vita-acquire-'));
    created.push(workDir);
    const service = new UsdaAcquireService(
      {
        importFromPath: async () => {
          throw new Error('translation failed');
        },
      } as never,
      new FileUsdaDownloadFetcher({
        'https://example.test/foundation.zip': fixtureZip,
      }),
    );

    await expect(
      service.acquire({
        source: 'download',
        datasetId: 'foundation',
        datasetVersion: 'fixture',
        downloadUrl: 'https://example.test/foundation.zip',
        zipPath: null,
        workDir,
        includeBranded: false,
        keepStaging: false,
      }),
    ).rejects.toThrow(/translation failed/);
    await expect(access(workDir)).rejects.toThrow();
  });

  it('retries an incomplete USDA zip and imports once a complete archive arrives', async () => {
    const incompleteZip = await writeIncompleteZip();
    const completeZip = await writeFixtureZip();
    const workDir = await mkdtemp(join(tmpdir(), 'vita-acquire-'));
    created.push(workDir);
    const fetcher = new SequenceUsdaDownloadFetcher([
      incompleteZip,
      completeZip,
    ]);
    const service = new UsdaAcquireService(
      {
        importFromPath: async () => successResult(),
      } as never,
      fetcher,
    );

    await service.acquire({
      source: 'download',
      datasetId: 'foundation',
      datasetVersion: 'fixture',
      downloadUrl: 'https://example.test/foundation.zip',
      zipPath: null,
      workDir,
      includeBranded: false,
      keepStaging: false,
    });
    expect(fetcher.calls).toBe(2);
    await expect(access(workDir)).rejects.toThrow();
  });

  it('fails after the maximum incomplete USDA zip retries', async () => {
    const incompleteZip = await writeIncompleteZip();
    const destinationDir = await mkdtemp(join(tmpdir(), 'vita-download-'));
    created.push(destinationDir);
    const destination = join(destinationDir, 'dataset.zip');
    const fetcher = new SequenceUsdaDownloadFetcher([incompleteZip]);

    await expect(
      downloadCompleteUsdaZip(
        fetcher,
        'https://example.test/foundation.zip',
        destination,
        { delayMs: 0 },
      ),
    ).rejects.toThrow(
      /incomplete archive after 5 attempts.*Retry the download, or upload the official USDA zip/,
    );
    expect(fetcher.calls).toBe(5);
  });
});

class SequenceUsdaDownloadFetcher implements UsdaDownloadFetcher {
  calls = 0;

  constructor(private readonly paths: readonly string[]) {}

  async download(_url: string, destination: string): Promise<void> {
    const source =
      this.paths[Math.min(this.calls, this.paths.length - 1)] ?? '';
    this.calls += 1;
    await writeFile(destination, await readFile(source));
  }
}

async function writeFixtureZip(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vita-fixture-zip-'));
  created.push(directory);
  const files = usdaFixtureFiles();
  const zipFiles: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    zipFiles[`usda-sample/${name}`] = text;
  }
  const zipPath = join(directory, 'dataset.zip');
  await mkdir(directory, { recursive: true });
  await writeFile(zipPath, writeStoredZip(zipFiles));
  return zipPath;
}

async function writeIncompleteZip(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vita-incomplete-zip-'));
  created.push(directory);
  const files = usdaFixtureFiles();
  const zipPath = join(directory, 'dataset.zip');
  await writeFile(
    zipPath,
    writeStoredZip({
      'usda-sample/nutrient.csv': files['nutrient.csv'] ?? '',
      'usda-sample/measure_unit.csv': files['measure_unit.csv'] ?? '',
      'usda-sample/food_category.csv': files['food_category.csv'] ?? '',
    }),
  );
  return zipPath;
}

function successResult(): UsdaBulkImportResult {
  return {
    datasets: [
      {
        directory: 'extracted',
        importId: '11111111-1111-4111-8111-111111111111',
        datasetVersion: 'fixture',
        foodCount: 2,
        nutrientCount: 2,
        portionCount: 2,
        stagingPurgedAt: '2026-12-25T00:00:00.000Z',
        stagingRowCount: 10,
        includeBranded: false,
        keepStaging: false,
        skippedBrandedFoods: 1,
        report: null,
      },
    ],
    skippedDirectories: [],
  };
}
