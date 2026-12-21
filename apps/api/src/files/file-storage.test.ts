import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  fileStorageKey,
  isSafeStorageKey,
  LocalDiskStorage,
  UnsafeStorageKeyError,
} from './file-storage.js';
import { sha256Hex } from './image-bytes.js';

const HOUSEHOLD = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const ASSET = '11111111-2222-4333-8444-555555555555';

describe('local file storage', () => {
  const directories: string[] = [];

  afterEach(() => {
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('stores the original bytes and a thumbnail under a generated key', async () => {
    const directory = createDir(directories);
    const storage = new LocalDiskStorage(directory);
    const bytes = Buffer.from('jpeg-bytes');
    const thumbnail = Buffer.from('thumb-bytes');
    const originalKey = fileStorageKey(HOUSEHOLD, ASSET, 'original');
    const thumbnailKey = fileStorageKey(HOUSEHOLD, ASSET, 'thumbnail');

    expect(isSafeStorageKey(originalKey)).toBe(true);
    await storage.write(originalKey, bytes);
    await storage.write(thumbnailKey, thumbnail);

    const stored = await storage.read(originalKey);
    expect(stored.equals(bytes)).toBe(true);
    expect(sha256Hex(stored)).toBe(sha256Hex(bytes));
    expect((await storage.read(thumbnailKey)).equals(thumbnail)).toBe(true);
    expect(existsSync(join(directory, HOUSEHOLD, ASSET, 'original'))).toBe(
      true,
    );
  });

  it('refuses a key that escapes the uploads directory', async () => {
    const directory = createDir(directories);
    const storage = new LocalDiskStorage(directory);
    const outside = join(directory, 'escaped.txt');

    await expect(
      storage.write('../escaped.txt', Buffer.from('nope')),
    ).rejects.toBeInstanceOf(UnsafeStorageKeyError);
    await expect(
      storage.write(`${HOUSEHOLD}/../../escaped.txt`, Buffer.from('nope')),
    ).rejects.toBeInstanceOf(UnsafeStorageKeyError);
    await expect(
      storage.write('/etc/passwd', Buffer.from('nope')),
    ).rejects.toBeInstanceOf(UnsafeStorageKeyError);
    expect(existsSync(outside)).toBe(false);
    expect(readAttempt(directory)).toBe(false);
  });

  it('treats a missing object as an error and a second delete as success', async () => {
    const directory = createDir(directories);
    const storage = new LocalDiskStorage(directory);
    const key = fileStorageKey(HOUSEHOLD, ASSET, 'original');
    await expect(storage.read(key)).rejects.toThrow('Stored file is missing.');
    await storage.delete(key);
    await storage.write(key, Buffer.from('once'));
    await storage.delete(key);
    await storage.delete(key);
    expect(existsSync(join(directory, HOUSEHOLD, ASSET, 'original'))).toBe(
      false,
    );
  });
});

function createDir(directories: string[]): string {
  const directory = mkdtempSync(join(tmpdir(), 'vita-uploads-'));
  directories.push(directory);
  return directory;
}

function readAttempt(directory: string): boolean {
  try {
    readFileSync(join(directory, 'escaped.txt'));
    return true;
  } catch {
    return false;
  }
}
