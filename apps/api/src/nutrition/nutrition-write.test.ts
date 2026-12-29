import { describe, expect, it } from 'vitest';
import {
  USDA_PURGE_BATCH,
  USDA_WRITE_PARAM_BUDGET,
  usdaWriteChunkSize,
} from './nutrition-write.js';

describe('USDA write batches', () => {
  it('keeps each insert under the PostgreSQL bind-parameter budget', () => {
    for (const columns of [3, 4, 6, 8, 12, 13, 21]) {
      const size = usdaWriteChunkSize(columns);
      expect(size).toBeGreaterThan(500);
      expect(size * columns).toBeLessThanOrEqual(USDA_WRITE_PARAM_BUDGET);
      expect(size * columns).toBeLessThan(65_535);
    }
  });

  it('purges staging in bounded batches', () => {
    expect(USDA_PURGE_BATCH).toBeGreaterThan(500);
    expect(USDA_PURGE_BATCH).toBeLessThan(65_535);
  });
});
