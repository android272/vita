import { createWriteStream } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import {
  NUTRITION_ZIP_MAX_COMPRESSED_BYTES,
  NUTRITION_ZIP_MAX_COMPRESSED_LABEL,
} from '../nutrition-zip.js';
import { assertAllowedCnfDownloadUrl } from './cnf-datasets.js';
import { missingCnfRequiredCsvFiles } from './cnf-zip.js';

export const CNF_DOWNLOAD_FETCHER = 'CNF_DOWNLOAD_FETCHER';
export const CNF_DOWNLOAD_MAX_ATTEMPTS = 5;
export const CNF_DOWNLOAD_RETRY_DELAY_MS = 200;
const MAX_REDIRECTS = 5;

export interface CnfDownloadByteProgress {
  receivedBytes: number;
  totalBytes: number | null;
}

export interface CnfDownloadFetcher {
  download(
    url: string,
    destination: string,
    onProgress?: (progress: CnfDownloadByteProgress) => void | Promise<void>,
  ): Promise<void>;
}

/**
 * Fetch the official CNF ZIP. Called only from the admin-triggered worker.
 * Follows HTTPS redirects to open.canada.ca or opencanada.blob.core.windows.net.
 * Tests replace this with a local fixture so CI never contacts Health Canada.
 */
export class HttpCnfDownloadFetcher implements CnfDownloadFetcher {
  async download(
    url: string,
    destination: string,
    onProgress?: (progress: CnfDownloadByteProgress) => void | Promise<void>,
  ): Promise<void> {
    assertAllowedCnfDownloadUrl(url, 'start');
    const response = await fetchAllowed(url);
    if (!response.ok) {
      throw new NutritionIngestionError(
        `CNF download failed with HTTP ${response.status}.`,
      );
    }
    const declared = response.headers.get('content-length');
    let totalBytes: number | null = null;
    if (declared !== null) {
      const size = Number(declared);
      if (Number.isFinite(size) && size > NUTRITION_ZIP_MAX_COMPRESSED_BYTES) {
        throw new NutritionIngestionError(
          `CNF zip is larger than the ${NUTRITION_ZIP_MAX_COMPRESSED_LABEL} limit.`,
        );
      }
      if (Number.isFinite(size) && size > 0) {
        totalBytes = size;
      }
    }
    if (response.body === null) {
      throw new NutritionIngestionError('CNF download returned an empty body.');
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
        if (received > NUTRITION_ZIP_MAX_COMPRESSED_BYTES) {
          throw new NutritionIngestionError(
            `CNF zip is larger than the ${NUTRITION_ZIP_MAX_COMPRESSED_LABEL} limit.`,
          );
        }
        await writeChunk(file, Buffer.from(chunk.value));
        await onProgress?.({ receivedBytes: received, totalBytes });
      }
    } finally {
      await closeStream(file);
    }
    if (received === 0) {
      throw new NutritionIngestionError('CNF download returned an empty body.');
    }
  }
}

/** Test double that copies a local zip and never opens a network connection. */
export class FileCnfDownloadFetcher implements CnfDownloadFetcher {
  constructor(private readonly files: Readonly<Record<string, string>>) {}

  async download(
    url: string,
    destination: string,
    onProgress?: (progress: CnfDownloadByteProgress) => void | Promise<void>,
  ): Promise<void> {
    const source = this.files[url];
    if (source === undefined) {
      throw new NutritionIngestionError(
        'No fixture zip is registered for the official CNF dataset.',
      );
    }
    const bytes = await readFile(source);
    if (bytes.length > NUTRITION_ZIP_MAX_COMPRESSED_BYTES) {
      throw new NutritionIngestionError(
        `CNF zip is larger than the ${NUTRITION_ZIP_MAX_COMPRESSED_LABEL} limit.`,
      );
    }
    await writeFile(destination, bytes);
    await onProgress?.({
      receivedBytes: bytes.length,
      totalBytes: bytes.length,
    });
  }
}

export interface CnfDownloadRetryOptions {
  maxAttempts?: number;
  delayMs?: number;
}

/**
 * Download the official CNF zip and retry when the archive is incomplete.
 * Each failed attempt deletes the incomplete file.
 */
export async function downloadCompleteCnfZip(
  fetcher: CnfDownloadFetcher,
  url: string,
  destination: string,
  options: CnfDownloadRetryOptions = {},
  onProgress?: (progress: CnfDownloadByteProgress) => void | Promise<void>,
): Promise<void> {
  const maxAttempts = options.maxAttempts ?? CNF_DOWNLOAD_MAX_ATTEMPTS;
  const delayMs = options.delayMs ?? CNF_DOWNLOAD_RETRY_DELAY_MS;
  let lastDetail = 'the archive was incomplete';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    await rm(destination, { force: true });
    await fetcher.download(url, destination, onProgress);
    try {
      const zipBytes = await readFile(destination);
      const missing = missingCnfRequiredCsvFiles(zipBytes);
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
    `Health Canada served an incomplete archive after ${maxAttempts} attempts (${lastDetail}). Retry the download, or upload the official CNF zip instead.`,
  );
}

async function fetchAllowed(startUrl: string): Promise<Response> {
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: Response;
    try {
      response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'application/zip,application/octet-stream',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
    } catch {
      throw new NutritionIngestionError('CNF download failed: network error.');
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (location === null || location.trim() === '') {
        throw new NutritionIngestionError(
          'CNF download redirected without a Location header.',
        );
      }
      const next = new URL(location, current).href;
      assertAllowedCnfDownloadUrl(next, 'redirect');
      current = next;
      continue;
    }
    return response;
  }
  throw new NutritionIngestionError(
    'CNF download followed too many redirects.',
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
