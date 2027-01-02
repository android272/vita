import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REFERENCE_STREAM_MEMORY_BOUND_BYTES } from './reference-stream-limits.js';

const SMALL_ROWS = 4_000;
const LARGE_ROWS = 16_000;
const here = dirname(fileURLToPath(import.meta.url));

describe('streamed reference-data memory', () => {
  it('keeps peak heap growth bounded and independent of input size', async () => {
    // Two fixture sizes run in a child process so the measurement is stable.
    const directory = await mkdtemp(join(tmpdir(), 'vita-stream-mem-'));
    try {
      const small = join(directory, 'small.csv');
      const large = join(directory, 'large.csv');
      await writeFixture(small, SMALL_ROWS);
      await writeFixture(large, LARGE_ROWS);
      const smallHeap = measureHeap(small);
      const largeHeap = measureHeap(large);
      expect(smallHeap).toBeLessThan(REFERENCE_STREAM_MEMORY_BOUND_BYTES);
      expect(largeHeap).toBeLessThan(REFERENCE_STREAM_MEMORY_BOUND_BYTES);
      expect(largeHeap).toBeLessThan(smallHeap * 2 + 8 * 1024 * 1024);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000);
});

async function writeFixture(path: string, rows: number): Promise<void> {
  const stream = createWriteStream(path);
  stream.write('id,name,note\n');
  for (let index = 1; index <= rows; index += 1) {
    stream.write(`${index},"food ${index}","${'n'.repeat(80)}"\n`);
  }
  stream.end();
  await finished(stream);
}

function measureHeap(path: string): number {
  const probeJs = join(
    here,
    '../../../dist/reference-data/pipeline/reference-stream-memory-probe.js',
  );
  if (!existsSync(probeJs)) {
    const build = spawnSync(
      'pnpm',
      ['exec', 'tsc', '-p', 'tsconfig.json', '--pretty', 'false'],
      { cwd: join(here, '../../..'), encoding: 'utf8' },
    );
    if (build.status !== 0) {
      throw new Error(build.stderr || build.stdout || 'tsc failed');
    }
  }
  const result = spawnSync(process.execPath, [probeJs, path], {
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || 'memory probe failed');
  }
  return Number(result.stdout.trim());
}
