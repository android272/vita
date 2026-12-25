import { createWriteStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  USDA_ZIP_MAX_COMPRESSED_BYTES,
  USDA_ZIP_MAX_COMPRESSED_LABEL,
} from './usda-zip.js';

export const USDA_DOWNLOAD_FETCHER = 'USDA_DOWNLOAD_FETCHER';

export interface UsdaDownloadFetcher {
  download(url: string, destination: string): Promise<void>;
}

/**
 * Fetch an official USDA CSV zip. Called only from the admin-triggered worker.
 * Tests replace this with a local fixture so CI never contacts USDA.
 */
export class HttpUsdaDownloadFetcher implements UsdaDownloadFetcher {
  async download(url: string, destination: string): Promise<void> {
    if (!url.startsWith('https://fdc.nal.usda.gov/fdc-datasets/')) {
      throw new NutritionIngestionError(
        'USDA download URL is not an official FoodData Central dataset.',
      );
    }
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: { Accept: 'application/zip,application/octet-stream' },
      });
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : 'network error';
      throw new NutritionIngestionError(`USDA download failed: ${detail}`);
    }
    if (!response.ok) {
      throw new NutritionIngestionError(
        `USDA download failed with HTTP ${response.status}.`,
      );
    }
    const declared = response.headers.get('content-length');
    if (declared !== null) {
      const size = Number(declared);
      if (Number.isFinite(size) && size > USDA_ZIP_MAX_COMPRESSED_BYTES) {
        throw new NutritionIngestionError(
          `USDA zip is larger than the ${USDA_ZIP_MAX_COMPRESSED_LABEL} limit.`,
        );
      }
    }
    if (response.body === null) {
      throw new NutritionIngestionError(
        'USDA download returned an empty body.',
      );
    }

    const file = createWriteStream(destination);
    let received = 0;
    try {
      const reader = response.body.getReader();
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) {
          break;
        }
        received += chunk.value.byteLength;
        if (received > USDA_ZIP_MAX_COMPRESSED_BYTES) {
          throw new NutritionIngestionError(
            `USDA zip is larger than the ${USDA_ZIP_MAX_COMPRESSED_LABEL} limit.`,
          );
        }
        await writeChunk(file, Buffer.from(chunk.value));
      }
    } finally {
      await closeStream(file);
    }
    if (received === 0) {
      throw new NutritionIngestionError(
        'USDA download returned an empty body.',
      );
    }
  }
}

/** Test double that copies a local zip and never opens a network connection. */
export class FileUsdaDownloadFetcher implements UsdaDownloadFetcher {
  constructor(private readonly files: Readonly<Record<string, string>>) {}

  async download(url: string, destination: string): Promise<void> {
    const source = this.files[url];
    if (source === undefined) {
      throw new NutritionIngestionError(
        `No fixture zip is registered for ${url}.`,
      );
    }
    const { readFile } = await import('node:fs/promises');
    const bytes = await readFile(source);
    if (bytes.length > USDA_ZIP_MAX_COMPRESSED_BYTES) {
      throw new NutritionIngestionError(
        `USDA zip is larger than the ${USDA_ZIP_MAX_COMPRESSED_LABEL} limit.`,
      );
    }
    await writeFile(destination, bytes);
  }
}

function writeChunk(
  file: ReturnType<typeof createWriteStream>,
  chunk: Buffer,
): Promise<void> {
  return new Promise((resolve, reject) => {
    file.write(chunk, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function closeStream(
  file: ReturnType<typeof createWriteStream>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    file.end((error: Error | null | undefined) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}
