import { createWriteStream } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  missingUsdaRequiredCsvFiles,
  USDA_ZIP_MAX_COMPRESSED_BYTES,
  USDA_ZIP_MAX_COMPRESSED_LABEL,
} from './usda-zip.js';

export const USDA_DOWNLOAD_FETCHER = 'USDA_DOWNLOAD_FETCHER';
export const USDA_DOWNLOAD_MAX_ATTEMPTS = 5;
export const USDA_DOWNLOAD_RETRY_DELAY_MS = 200;

export interface UsdaDownloadByteProgress {
  receivedBytes: number;
  totalBytes: number | null;
}

export interface UsdaDownloadFetcher {
  download(
    url: string,
    destination: string,
    onProgress?: (progress: UsdaDownloadByteProgress) => void | Promise<void>,
  ): Promise<void>;
}

/**
 * Fetch an official USDA CSV zip. Called only from the admin-triggered worker.
 * Tests replace this with a local fixture so CI never contacts USDA.
 */
export class HttpUsdaDownloadFetcher implements UsdaDownloadFetcher {
  async download(
    url: string,
    destination: string,
    onProgress?: (progress: UsdaDownloadByteProgress) => void | Promise<void>,
  ): Promise<void> {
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
        headers: {
          Accept: 'application/zip,application/octet-stream',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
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
    let totalBytes: number | null = null;
    if (declared !== null) {
      const size = Number(declared);
      if (Number.isFinite(size) && size > USDA_ZIP_MAX_COMPRESSED_BYTES) {
        throw new NutritionIngestionError(
          `USDA zip is larger than the ${USDA_ZIP_MAX_COMPRESSED_LABEL} limit.`,
        );
      }
      if (Number.isFinite(size) && size > 0) {
        totalBytes = size;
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
        await onProgress?.({ receivedBytes: received, totalBytes });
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

  async download(
    url: string,
    destination: string,
    onProgress?: (progress: UsdaDownloadByteProgress) => void | Promise<void>,
  ): Promise<void> {
    const source = this.files[url];
    if (source === undefined) {
      throw new NutritionIngestionError(
        `No fixture zip is registered for ${url}.`,
      );
    }
    const bytes = await readFile(source);
    if (bytes.length > USDA_ZIP_MAX_COMPRESSED_BYTES) {
      throw new NutritionIngestionError(
        `USDA zip is larger than the ${USDA_ZIP_MAX_COMPRESSED_LABEL} limit.`,
      );
    }
    await writeFile(destination, bytes);
    await onProgress?.({
      receivedBytes: bytes.length,
      totalBytes: bytes.length,
    });
  }
}

export interface UsdaDownloadRetryOptions {
  maxAttempts?: number;
  delayMs?: number;
}

/**
 * Download an official USDA zip and retry when the archive is incomplete.
 * USDA's CDN sometimes serves a Foundation Foods zip that is missing
 * required CSV files. Each failed attempt deletes the incomplete file.
 */
export async function downloadCompleteUsdaZip(
  fetcher: UsdaDownloadFetcher,
  url: string,
  destination: string,
  options: UsdaDownloadRetryOptions = {},
  onProgress?: (progress: UsdaDownloadByteProgress) => void | Promise<void>,
): Promise<void> {
  const maxAttempts = options.maxAttempts ?? USDA_DOWNLOAD_MAX_ATTEMPTS;
  const delayMs = options.delayMs ?? USDA_DOWNLOAD_RETRY_DELAY_MS;
  let lastDetail = 'the archive was incomplete';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    await rm(destination, { force: true });
    await fetcher.download(url, destination, onProgress);
    try {
      const zipBytes = await readFile(destination);
      const missing = missingUsdaRequiredCsvFiles(zipBytes);
      if (missing.length === 0) {
        return;
      }
      lastDetail = `missing ${missing.join(', ')}`;
    } catch (error: unknown) {
      lastDetail =
        error instanceof Error
          ? error.message
          : 'the archive could not be read';
    }
    await rm(destination, { force: true });
    if (attempt < maxAttempts) {
      await delay(delayMs * attempt);
    }
  }

  throw new NutritionIngestionError(
    `USDA served an incomplete archive after ${maxAttempts} attempts (${lastDetail}). Retry the download, or upload the official USDA zip instead.`,
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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
