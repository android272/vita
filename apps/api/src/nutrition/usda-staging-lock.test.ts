import { describe, expect, it } from 'vitest';
import { usdaStagingLockKeys } from './usda-staging-lock.js';

describe('USDA staging load locks', () => {
  it('derives stable signed int4 advisory-lock keys from an import id', () => {
    const keys = usdaStagingLockKeys('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
    expect(keys).toEqual(
      usdaStagingLockKeys('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'),
    );
    expect(keys[0]).toBeGreaterThanOrEqual(-0x8000_0000);
    expect(keys[0]).toBeLessThanOrEqual(0x7fff_ffff);
    expect(keys[1]).toBe(198);
    expect(
      usdaStagingLockKeys('ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee')[0],
    ).not.toBe(keys[0]);
  });
});
