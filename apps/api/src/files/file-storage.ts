import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const STORAGE_KEY =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(original|thumbnail)$/;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type StorageObjectKind = 'original' | 'thumbnail';

/**
 * Writes and reads bytes by a server-generated key.
 * Implementations must refuse any key they did not accept as safe.
 */
export interface FileStorageBackend {
  write(key: string, bytes: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

export const FILE_STORAGE = Symbol('FILE_STORAGE');

/** The key is not a generated FileAsset key, or it escapes the uploads directory. */
export class UnsafeStorageKeyError extends Error {
  constructor() {
    super('Storage key is not a generated file key.');
    this.name = 'UnsafeStorageKeyError';
  }
}

/** The uploads directory could not be used. The message does not include the path. */
export class UploadsDirectoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UploadsDirectoryError';
  }
}

/** A stored object is missing. The message does not include the key. */
export class StoredObjectMissingError extends Error {
  constructor() {
    super('Stored file is missing.');
    this.name = 'StoredObjectMissingError';
  }
}

/**
 * Relative key for one object. Both ids are server UUIDs.
 * The result contains no user-supplied path.
 */
export function fileStorageKey(
  householdId: string,
  assetId: string,
  kind: StorageObjectKind,
): string {
  return `${requireUuid(householdId)}/${requireUuid(assetId)}/${kind}`;
}

export function isSafeStorageKey(key: string): boolean {
  return STORAGE_KEY.test(key);
}

/**
 * Local disk storage rooted at a directory the server configured.
 * Writes land in a temporary file in the same directory, then rename into place.
 */
export class LocalDiskStorage implements FileStorageBackend {
  private readonly root: string;

  constructor(root: string) {
    if (root.trim() === '' || root.includes('\0')) {
      throw new UploadsDirectoryError('UPLOADS_DIR is not set.');
    }
    this.root = path.resolve(root);
  }

  directory(): string {
    return this.root;
  }

  async write(key: string, bytes: Buffer): Promise<void> {
    const target = this.resolve(key);
    try {
      await mkdir(path.dirname(target), { recursive: true });
      const temporary = `${target}.partial`;
      await writeFile(temporary, bytes);
      await rename(temporary, target);
    } catch (error: unknown) {
      if (error instanceof UnsafeStorageKeyError) {
        throw error;
      }
      throw storageError('store', error);
    }
  }

  async read(key: string): Promise<Buffer> {
    const target = this.resolve(key);
    try {
      return await readFile(target);
    } catch (error: unknown) {
      if (isEnoent(error)) {
        throw new StoredObjectMissingError();
      }
      throw storageError('read', error);
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.resolve(key);
    try {
      await rm(target, { force: true });
    } catch (error: unknown) {
      if (isEnoent(error)) {
        return;
      }
      throw storageError('delete', error);
    }
  }

  private resolve(key: string): string {
    if (!isSafeStorageKey(key)) {
      throw new UnsafeStorageKeyError();
    }
    const full = path.resolve(this.root, key);
    const relative = path.relative(this.root, full);
    if (
      relative.startsWith('..') ||
      path.isAbsolute(relative) ||
      relative === ''
    ) {
      throw new UnsafeStorageKeyError();
    }
    return full;
  }
}

function requireUuid(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!UUID.test(trimmed)) {
    throw new Error('File storage key requires a UUID.');
  }
  return trimmed;
}

function storageError(action: string, error: unknown): UploadsDirectoryError {
  const code = errnoCode(error);
  return new UploadsDirectoryError(`Could not ${action} the file (${code}).`);
}

function errnoCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return 'unknown';
}

function isEnoent(error: unknown): boolean {
  return errnoCode(error) === 'ENOENT';
}
