import { describe, expect, it } from 'vitest';
import {
  assertAllowedCnfDownloadUrl,
  officialCnfDataset,
} from './cnf-datasets.js';
import { downloadCompleteCnfZip } from './cnf-download.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeStoredZip } from '../usda-zip-write.js';
import { cnfFixtureFiles } from './cnf-fixture.js';

describe('CNF download metadata', () => {
  it('accepts the official start URL and the published blob redirect host', () => {
    const official = officialCnfDataset('cnf_2026');
    expect(
      assertAllowedCnfDownloadUrl(official.downloadUrl, 'start').hostname,
    ).toBe('open.canada.ca');
    expect(
      assertAllowedCnfDownloadUrl(
        'https://opencanada.blob.core.windows.net/opengovprod/resources/example.zip?sig=secret',
        'redirect',
      ).hostname,
    ).toBe('opencanada.blob.core.windows.net');
  });

  it('rejects an unexpected redirect host and a non-HTTPS URL', () => {
    expect(() =>
      assertAllowedCnfDownloadUrl('https://evil.example/cnf.zip', 'redirect'),
    ).toThrow(/unexpected host/);
    expect(() =>
      assertAllowedCnfDownloadUrl(
        'http://opencanada.blob.core.windows.net/file.zip',
        'redirect',
      ),
    ).toThrow(/official Canadian Nutrient File/);
    expect(() =>
      assertAllowedCnfDownloadUrl('https://example.test/cnf.zip', 'start'),
    ).toThrow(/official Canadian Nutrient File/);
  });

  it('retries an incomplete CNF zip and fails after the attempt limit', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'vita-cnf-download-'));
    const incomplete = join(directory, 'incomplete.zip');
    await writeFile(
      incomplete,
      writeStoredZip({ 'cnf-sample/Food_Name.csv': 'Food_Code\n' }),
    );
    const destination = join(directory, 'dataset.zip');
    let calls = 0;
    await expect(
      downloadCompleteCnfZip(
        {
          download: async (_url, dest) => {
            calls += 1;
            await writeFile(
              dest,
              await (await import('node:fs/promises')).readFile(incomplete),
            );
          },
        },
        officialCnfDataset('cnf_2026').downloadUrl,
        destination,
        { delayMs: 0 },
      ),
    ).rejects.toThrow(/incomplete archive after 5 attempts/);
    expect(calls).toBe(5);

    const complete = join(directory, 'complete.zip');
    const files = cnfFixtureFiles();
    const zipFiles: Record<string, string> = {};
    for (const [name, text] of Object.entries(files)) {
      zipFiles[`cnf-sample/${name}`] = text;
    }
    await writeFile(complete, writeStoredZip(zipFiles));
    calls = 0;
    await downloadCompleteCnfZip(
      {
        download: async (_url, dest) => {
          calls += 1;
          await writeFile(
            dest,
            await (
              await import('node:fs/promises')
            ).readFile(calls === 1 ? incomplete : complete),
          );
        },
      },
      officialCnfDataset('cnf_2026').downloadUrl,
      destination,
      { delayMs: 0 },
    );
    expect(calls).toBe(2);
    await rm(directory, { recursive: true, force: true });
  });
});
