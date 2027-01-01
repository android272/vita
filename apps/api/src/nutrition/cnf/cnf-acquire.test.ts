import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writeStoredZip } from '../usda-zip-write.js';
import { CnfAcquireService } from './cnf-acquire.service.js';
import { officialCnfDataset } from './cnf-datasets.js';
import { FileCnfDownloadFetcher } from './cnf-download.js';
import { cnfFixtureFiles } from './cnf-fixture.js';

const created: string[] = [];

describe('CNF acquire', () => {
  afterEach(async () => {
    await Promise.all(
      created
        .splice(0)
        .map((path) => rm(path, { recursive: true, force: true })),
    );
  });

  it('imports a downloaded fixture and cleans temp files after success', async () => {
    const fixtureZip = await writeFixtureZip();
    const workDir = await mkdtemp(join(tmpdir(), 'vita-cnf-acquire-'));
    created.push(workDir);
    const imported: string[] = [];
    const service = new CnfAcquireService(
      {
        importFromPath: async (request: { path: string }) => {
          imported.push(request.path);
          return successResult();
        },
        recordAcquireFailure: async () => undefined,
      } as never,
      new FileCnfDownloadFetcher({
        [officialCnfDataset('cnf_2026').downloadUrl]: fixtureZip,
      }),
    );

    await service.acquire({
      source: 'download',
      datasetId: 'cnf_2026',
      datasetVersion: 'Canadian Nutrient File 2026',
      downloadUrl: officialCnfDataset('cnf_2026').downloadUrl,
      zipPath: null,
      workDir,
      keepStaging: false,
    });

    expect(imported).toHaveLength(1);
    expect(imported[0]).toContain(workDir);
    await expect(access(workDir)).rejects.toThrow();
  });

  it('cleans temp files after a failed import', async () => {
    const fixtureZip = await writeFixtureZip();
    const workDir = await mkdtemp(join(tmpdir(), 'vita-cnf-acquire-'));
    created.push(workDir);
    const service = new CnfAcquireService(
      {
        importFromPath: async () => {
          throw new Error('translation failed');
        },
        recordAcquireFailure: async () => undefined,
      } as never,
      new FileCnfDownloadFetcher({
        [officialCnfDataset('cnf_2026').downloadUrl]: fixtureZip,
      }),
    );

    await expect(
      service.acquire({
        source: 'download',
        datasetId: 'cnf_2026',
        datasetVersion: 'Canadian Nutrient File 2026',
        downloadUrl: officialCnfDataset('cnf_2026').downloadUrl,
        zipPath: null,
        workDir,
        keepStaging: false,
      }),
    ).rejects.toThrow(/translation failed/);
    await expect(access(workDir)).rejects.toThrow();
  });
});

async function writeFixtureZip(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vita-cnf-fixture-zip-'));
  created.push(directory);
  const files = cnfFixtureFiles();
  const zipFiles: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    zipFiles[`cnf-sample/${name}`] = text;
  }
  const zipPath = join(directory, 'dataset.zip');
  await mkdir(directory, { recursive: true });
  await writeFile(zipPath, writeStoredZip(zipFiles));
  return zipPath;
}

function successResult() {
  return {
    datasets: [
      {
        directory: 'extracted',
        importId: '11111111-1111-4111-8111-111111111111',
        datasetVersion: 'Canadian Nutrient File 2026',
        foodCount: 2,
        nutrientCount: 2,
        portionCount: 2,
        stagingPurgedAt: '2026-12-25T00:00:00.000Z',
        stagingRowCount: 10,
        keepStaging: false,
        report: null,
        meta: {},
      },
    ],
    skippedDirectories: [],
  };
}
