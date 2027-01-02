import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  fingerprintInputFiles,
  fingerprintsMatch,
  listDirectoryInputFiles,
  optionsMatch,
} from './reference-import-checkpoint.js';

const temps: string[] = [];

afterEach(async () => {
  await Promise.all(
    temps.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('reference import checkpoints', () => {
  it('fingerprints files and rejects a changed digest', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'vita-checkpoint-'));
    temps.push(directory);
    await writeFile(join(directory, 'foods.json'), '{"foods":[]}');
    const files = await listDirectoryInputFiles(directory);
    const first = await fingerprintInputFiles(files);
    expect(first).toHaveLength(1);
    expect(first[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    await writeFile(join(directory, 'foods.json'), '{"foods":[{}]}');
    const second = await fingerprintInputFiles(
      await listDirectoryInputFiles(directory),
    );
    expect(fingerprintsMatch(first, second)).toBe(false);
  });

  it('compares source options without depending on key order', () => {
    expect(
      optionsMatch(
        { includeBranded: false, keepStaging: false },
        { keepStaging: false, includeBranded: false },
      ),
    ).toBe(true);
    expect(
      optionsMatch({ includeBranded: false }, { includeBranded: true }),
    ).toBe(false);
  });
});
