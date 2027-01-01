import { createReadStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { createGunzip } from 'node:zlib';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';

const GZIP_MAGIC_0 = 0x1f;
const GZIP_MAGIC_1 = 0x8b;

export interface NutritionFileByteProgress {
  processedBytes: number;
  totalBytes: number;
}

/**
 * Stream a local file as UTF-8 text.
 * Gzip is detected by the file signature, not the file name.
 * Decoding is incremental so a multi-byte character split across chunks
 * is preserved. `processedBytes` counts bytes read from disk.
 */
export async function* streamNutritionFileText(
  path: string,
  fileName: string,
  onBytes?: (progress: NutritionFileByteProgress) => void,
): AsyncGenerator<string> {
  const info = await stat(path);
  const totalBytes = info.size;
  const gzip = await fileHasGzipSignature(path);
  const input = createReadStream(path);
  let processedBytes = 0;
  input.on('data', (chunk: string | Buffer) => {
    processedBytes +=
      typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
    onBytes?.({ processedBytes, totalBytes });
  });

  const decoded = gzip ? input.pipe(createGunzip()) : input;
  const decoder = new TextDecoder('utf-8');
  try {
    for await (const chunk of decoded) {
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      const text = decoder.decode(buffer, { stream: true });
      if (text.length > 0) {
        yield text;
      }
    }
    const tail = decoder.decode();
    if (tail.length > 0) {
      yield tail;
    }
  } catch (error: unknown) {
    if (gzip && isTruncatedGzip(error)) {
      throw new NutritionIngestionError(`${fileName} gzip data is truncated.`);
    }
    const message =
      error instanceof Error ? error.message : 'The file could not be read.';
    throw new NutritionIngestionError(
      `${fileName} could not be read: ${message}`,
    );
  }
}

export async function nutritionFileSize(path: string): Promise<number> {
  const info = await stat(path);
  return info.size;
}

async function fileHasGzipSignature(path: string): Promise<boolean> {
  const handle = await open(path, 'r');
  try {
    const header = Buffer.alloc(2);
    const result = await handle.read(header, 0, 2, 0);
    return (
      result.bytesRead === 2 &&
      header[0] === GZIP_MAGIC_0 &&
      header[1] === GZIP_MAGIC_1
    );
  } finally {
    await handle.close();
  }
}

function isTruncatedGzip(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = 'code' in error ? error.code : undefined;
  const message = error instanceof Error ? error.message : '';
  return (
    code === 'Z_BUF_ERROR' ||
    code === 'Z_DATA_ERROR' ||
    /unexpected end of file|unexpected eof|truncated/i.test(message)
  );
}
