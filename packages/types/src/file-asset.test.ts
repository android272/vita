import { describe, expect, it } from 'vitest';
import { isFileAssetStatus } from './file-asset.js';

describe('FileAsset status', () => {
  it('accepts the two upload states', () => {
    expect(isFileAssetStatus('PENDING')).toBe(true);
    expect(isFileAssetStatus('READY')).toBe(true);
    expect(isFileAssetStatus('deleted')).toBe(false);
  });
});
