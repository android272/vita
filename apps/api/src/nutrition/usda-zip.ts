import { inflateRawSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { USDA_REQUIRED_FILES } from './usda-layout.js';
import { isPathInsideRoot } from './usda-path.js';

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const ZIP64_EOCD_LOCATOR = 0x07064b50;
const MAX_ENTRIES = 400;
const MAX_NAME_BYTES = 512;

export const USDA_ZIP_MAX_COMPRESSED_BYTES = 64 * 1024 * 1024;
export const USDA_ZIP_MAX_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;
export const USDA_ZIP_MAX_COMPRESSED_LABEL = '64 MiB';

export class UsdaZipError extends NutritionIngestionError {
  constructor(message: string) {
    super(message);
    this.name = 'UsdaZipError';
  }
}

export interface UsdaZipExtractResult {
  files: string[];
  uncompressedBytes: number;
}

interface CentralEntry {
  name: string;
  method: number;
  flags: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  crc: number;
}

/**
 * Extract a USDA CSV zip into `destination`.
 * Entries that would leave that directory (zip-slip), absolute paths, and
 * encrypted or unsupported compression methods are rejected. Nothing is
 * written outside `destination`.
 */
export async function extractUsdaZip(
  zipBytes: Buffer,
  destination: string,
): Promise<UsdaZipExtractResult> {
  if (zipBytes.length === 0) {
    throw new UsdaZipError('USDA zip is empty.');
  }
  if (zipBytes.length > USDA_ZIP_MAX_COMPRESSED_BYTES) {
    throw new UsdaZipError(
      `USDA zip is larger than the ${USDA_ZIP_MAX_COMPRESSED_LABEL} limit.`,
    );
  }

  const entries = readCentralDirectory(zipBytes);
  if (entries.length === 0) {
    throw new UsdaZipError('USDA zip contains no files.');
  }
  if (entries.length > MAX_ENTRIES) {
    throw new UsdaZipError(
      `USDA zip contains more than ${MAX_ENTRIES} entries.`,
    );
  }

  await mkdir(destination, { recursive: true });
  const written: string[] = [];
  let uncompressedBytes = 0;

  for (const entry of entries) {
    const target = resolveZipTarget(destination, entry.name);
    if (entry.name.endsWith('/')) {
      await mkdir(target, { recursive: true });
      continue;
    }
    if ((entry.flags & 0x1) !== 0) {
      throw new UsdaZipError('Encrypted USDA zip entries are not supported.');
    }
    uncompressedBytes += entry.uncompressedSize;
    if (uncompressedBytes > USDA_ZIP_MAX_UNCOMPRESSED_BYTES) {
      throw new UsdaZipError(
        'USDA zip uncompressed size is larger than the 256 MiB limit.',
      );
    }
    const data = readEntryData(zipBytes, entry);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
    written.push(target);
  }

  return { files: written, uncompressedBytes };
}

/** Read zip entry names without extracting. Used to reject zip-slip early. */
export function listUsdaZipEntries(zipBytes: Buffer): string[] {
  return readCentralDirectory(zipBytes).map((entry) => entry.name);
}

/**
 * Required CSV names missing from a USDA zip.
 * Entries may sit in a nested dataset directory.
 */
export function missingUsdaRequiredCsvFiles(zipBytes: Buffer): string[] {
  const present = new Set(
    listUsdaZipEntries(zipBytes)
      .filter((name) => !name.endsWith('/'))
      .map((name) => basename(name)),
  );
  return USDA_REQUIRED_FILES.filter((name) => !present.has(name));
}

function readCentralDirectory(zipBytes: Buffer): CentralEntry[] {
  const eocd = findEocd(zipBytes);
  if (eocd.entryCount === 0xffff || eocd.centralSize === 0xffffffff) {
    throw new UsdaZipError('ZIP64 USDA archives are not supported.');
  }
  if (eocd.centralOffset + eocd.centralSize > zipBytes.length) {
    throw new UsdaZipError('USDA zip central directory is truncated.');
  }

  const entries: CentralEntry[] = [];
  let offset = eocd.centralOffset;
  for (let index = 0; index < eocd.entryCount; index += 1) {
    if (offset + 46 > zipBytes.length) {
      throw new UsdaZipError('USDA zip central directory is truncated.');
    }
    if (zipBytes.readUInt32LE(offset) !== CENTRAL_SIG) {
      throw new UsdaZipError('USDA zip central directory is invalid.');
    }
    const flags = zipBytes.readUInt16LE(offset + 8);
    const method = zipBytes.readUInt16LE(offset + 10);
    const crc = zipBytes.readUInt32LE(offset + 16);
    const compressedSize = zipBytes.readUInt32LE(offset + 20);
    const uncompressedSize = zipBytes.readUInt32LE(offset + 24);
    const nameLen = zipBytes.readUInt16LE(offset + 28);
    const extraLen = zipBytes.readUInt16LE(offset + 30);
    const commentLen = zipBytes.readUInt16LE(offset + 32);
    const localHeaderOffset = zipBytes.readUInt32LE(offset + 42);
    if (nameLen === 0 || nameLen > MAX_NAME_BYTES) {
      throw new UsdaZipError('USDA zip entry name is missing or too long.');
    }
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd + extraLen + commentLen > zipBytes.length) {
      throw new UsdaZipError('USDA zip central directory is truncated.');
    }
    const name = zipBytes.subarray(nameStart, nameEnd).toString('utf8');
    entries.push({
      name,
      method,
      flags,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      crc,
    });
    offset = nameEnd + extraLen + commentLen;
  }
  return entries;
}

function readEntryData(zipBytes: Buffer, entry: CentralEntry): Buffer {
  const header = entry.localHeaderOffset;
  if (header + 30 > zipBytes.length) {
    throw new UsdaZipError(`USDA zip entry "${entry.name}" is truncated.`);
  }
  if (zipBytes.readUInt32LE(header) !== LOCAL_SIG) {
    throw new UsdaZipError(`USDA zip entry "${entry.name}" is invalid.`);
  }
  const nameLen = zipBytes.readUInt16LE(header + 26);
  const extraLen = zipBytes.readUInt16LE(header + 28);
  const dataStart = header + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > zipBytes.length) {
    throw new UsdaZipError(`USDA zip entry "${entry.name}" is truncated.`);
  }
  const compressed = zipBytes.subarray(dataStart, dataEnd);
  let data: Buffer;
  if (entry.method === 0) {
    data = Buffer.from(compressed);
  } else if (entry.method === 8) {
    try {
      data = inflateRawSync(compressed);
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : 'inflate failed';
      throw new UsdaZipError(
        `USDA zip entry "${entry.name}" could not be decompressed: ${detail}`,
      );
    }
  } else {
    throw new UsdaZipError(
      `USDA zip entry "${entry.name}" uses unsupported compression.`,
    );
  }
  if (data.length !== entry.uncompressedSize) {
    throw new UsdaZipError(
      `USDA zip entry "${entry.name}" has an unexpected size.`,
    );
  }
  return data;
}

function resolveZipTarget(destination: string, entryName: string): string {
  if (entryName.includes('\0') || entryName.includes('\\')) {
    throw new UsdaZipError(
      `USDA zip entry "${entryName}" is not a safe relative path.`,
    );
  }
  const trimmed = entryName.replace(/\/+$/, '');
  if (trimmed === '' || trimmed === '.' || trimmed === '..') {
    throw new UsdaZipError(
      `USDA zip entry "${entryName}" is not a safe relative path.`,
    );
  }
  if (trimmed.startsWith('/') || /^[A-Za-z]:/.test(trimmed)) {
    throw new UsdaZipError(
      `USDA zip entry "${entryName}" uses an absolute path.`,
    );
  }
  const parts = trimmed.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    throw new UsdaZipError(
      `USDA zip entry "${entryName}" is outside the extract directory.`,
    );
  }
  const target = resolve(destination, trimmed);
  if (!isPathInsideRoot(destination, target)) {
    throw new UsdaZipError(
      `USDA zip entry "${entryName}" is outside the extract directory.`,
    );
  }
  return target;
}

function findEocd(zipBytes: Buffer): {
  entryCount: number;
  centralSize: number;
  centralOffset: number;
} {
  const min = Math.max(0, zipBytes.length - 22 - 0xffff);
  for (let offset = zipBytes.length - 22; offset >= min; offset -= 1) {
    if (zipBytes.readUInt32LE(offset) !== EOCD_SIG) {
      continue;
    }
    const commentLen = zipBytes.readUInt16LE(offset + 20);
    if (offset + 22 + commentLen !== zipBytes.length) {
      continue;
    }
    if (
      offset >= 20 &&
      zipBytes.readUInt32LE(offset - 20) === ZIP64_EOCD_LOCATOR
    ) {
      throw new UsdaZipError('ZIP64 USDA archives are not supported.');
    }
    return {
      entryCount: zipBytes.readUInt16LE(offset + 10),
      centralSize: zipBytes.readUInt32LE(offset + 12),
      centralOffset: zipBytes.readUInt32LE(offset + 16),
    };
  }
  throw new UsdaZipError('USDA zip is missing the end of central directory.');
}
