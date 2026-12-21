import { describe, expect, it } from 'vitest';
import {
  claimFromHouseholdQuery,
  parseFileAssetId,
  parseUploadRequest,
} from './file-asset-http.js';
import { DEFAULT_UPLOADS_DIR, readUploadsDir } from './uploads-dir.js';

describe('file upload requests', () => {
  it('reads personal and a household claim, and rejects server-owned fields', () => {
    expect(parseUploadRequest(undefined)).toEqual({
      personal: false,
      claim: { supplied: false },
    });
    expect(parseUploadRequest({ personal: 'true' })).toMatchObject({
      personal: true,
    });
    expect(parseUploadRequest({ personal: false, householdId: null })).toEqual({
      personal: false,
      claim: { supplied: false },
    });
    expect(() => parseUploadRequest({ userId: 'someone' })).toThrow(
      'Unexpected field userId.',
    );
    expect(() => parseUploadRequest({ storageKey: '../secret' })).toThrow(
      'Unexpected field storageKey.',
    );
    expect(() => parseUploadRequest({ personal: 'yes' })).toThrow(
      'personal must be true or false.',
    );
    expect(parseFileAssetId('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')).toBe(
      'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    );
    expect(() => parseFileAssetId('../etc/passwd')).toThrow(
      'File id must be a UUID.',
    );
    expect(claimFromHouseholdQuery(undefined)).toEqual({ supplied: false });
    expect(claimFromHouseholdQuery('abc')).toEqual({
      supplied: true,
      householdId: 'abc',
    });
  });
});

describe('UPLOADS_DIR', () => {
  it('defaults to the production directory and resolves a configured path', () => {
    expect(readUploadsDir({})).toBe(DEFAULT_UPLOADS_DIR);
    expect(readUploadsDir({ UPLOADS_DIR: '   ' })).toBe(DEFAULT_UPLOADS_DIR);
    expect(readUploadsDir({ UPLOADS_DIR: '/data/uploads' })).toBe(
      '/data/uploads',
    );
    expect(() => readUploadsDir({ UPLOADS_DIR: '/data/\0uploads' })).toThrow(
      'UPLOADS_DIR contains a null byte.',
    );
  });
});
