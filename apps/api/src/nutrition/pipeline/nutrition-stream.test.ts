import { gzipSync } from 'node:zlib';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCsv } from '../csv.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import { streamNutritionCsvRecords } from './nutrition-csv-stream.js';
import { streamNutritionJsonlRecords } from './nutrition-jsonl-stream.js';
import {
  batchNutritionRecords,
  csvRecordBytes,
} from './nutrition-record-batch.js';

const created: string[] = [];

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('streamed nutrition readers', () => {
  it('parses plain and gzip CSV, including records split across chunks', async () => {
    const text =
      '\uFEFFfdc_id,description\r\n321358,"Hummus, commercial"\n167512,"say ""hi""\nstill milk"\n';
    const expected = parseCsv(text);
    const plain = await writeTemp('food.csv', text);
    const gzipped = await writeTemp('food.csv.gz', gzipSync(text));
    await expect(readCsv(plain, 3)).resolves.toEqual([
      expected.headers,
      ...expected.rows,
    ]);
    await expect(readCsv(gzipped, 5)).resolves.toEqual([
      expected.headers,
      ...expected.rows,
    ]);
  });

  it('parses tab-separated records and JSON Lines', async () => {
    const tsv = await writeTemp('food.tsv', 'id\tname\n1\tapple\n2\t"a\tb"\n');
    const rows: string[][] = [];
    for await (const record of streamNutritionCsvRecords(tsv, {
      fileName: 'food.tsv',
      delimiter: '\t',
    })) {
      rows.push([...record.fields]);
    }
    expect(rows).toEqual([
      ['id', 'name'],
      ['1', 'apple'],
      ['2', 'a\tb'],
    ]);

    const jsonl = await writeTemp(
      'foods.jsonl',
      '{"id":"1","name":"apple"}\n{"id":"2","name":"pear"}\n',
    );
    const values: unknown[] = [];
    for await (const record of streamNutritionJsonlRecords(jsonl, {
      fileName: 'foods.jsonl',
    })) {
      values.push(record.value);
    }
    expect(values).toEqual([
      { id: '1', name: 'apple' },
      { id: '2', name: 'pear' },
    ]);
  });

  it('fails with the file name and record number for oversized records and truncated gzip', async () => {
    const huge = await writeTemp('huge.csv', `id\n${'a'.repeat(1_048_577)}\n`);
    await expect(readCsv(huge, 64)).rejects.toThrow(
      'huge.csv record 2 is larger than 1048576 bytes.',
    );

    const truncated = await writeTemp(
      'cut.csv.gz',
      gzipSync('id,name\n1,apple\n').subarray(0, 12),
    );
    await expect(readCsv(truncated, 8)).rejects.toThrow(
      NutritionIngestionError,
    );
    await expect(readCsv(truncated, 8)).rejects.toThrow(
      /cut.csv.gz record \d+ gzip data is truncated/,
    );
  });

  it('emits batches limited by rows and bytes', async () => {
    async function* records() {
      yield { fields: ['a'] };
      yield { fields: ['b'] };
      yield { fields: ['c'] };
    }
    const batches: string[][] = [];
    for await (const batch of batchNutritionRecords(
      records(),
      (record) => csvRecordBytes(record.fields),
      { maxRows: 2, maxBytes: 100 },
    )) {
      batches.push(batch.map((record) => record.fields[0] ?? ''));
    }
    expect(batches).toEqual([['a', 'b'], ['c']]);
  });
});

async function writeTemp(name: string, data: string | Buffer): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'vita-stream-'));
  created.push(directory);
  const path = join(directory, name);
  await writeFile(path, data);
  return path;
}

async function readCsv(path: string, _chunkHint: number): Promise<string[][]> {
  const rows: string[][] = [];
  for await (const record of streamNutritionCsvRecords(path, {
    fileName: path.split('/').pop() ?? 'file.csv',
  })) {
    rows.push([...record.fields]);
  }
  return rows;
}
