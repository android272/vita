import { describe, expect, it } from 'vitest';
import {
  NutritionImportReportBuilder,
  boundReport,
  emptyEntityCountMap,
  sampleFromSourceId,
} from './nutrition-import-report.js';

describe('nutrition import report', () => {
  it('keeps at most five sample ids and drops raw cell text', () => {
    const builder = new NutritionImportReportBuilder();
    builder.applyInspection({
      skipped: [
        {
          entityType: 'foods',
          reason: 'branded_excluded',
          count: 6,
          samples: [
            sampleFromSourceId('1', null, null),
            sampleFromSourceId('2', null, null),
            sampleFromSourceId('3', null, null),
            sampleFromSourceId('4', null, null),
            sampleFromSourceId('5', null, null),
            sampleFromSourceId('Hummus, commercial', 'food.csv', 2),
          ],
        },
      ],
      rejected: [],
      unmappedNutrients: [],
      skippedCounts: { foods: 6 },
      rejectedCounts: {},
    });
    const report = builder.snapshot();
    expect(report.skipped[0]?.samples).toHaveLength(5);
    expect(JSON.stringify(report)).not.toContain('Hummus');
    expect(report.entities.foods.skipped).toBe(6);
  });

  it('moves extra reason and unmapped groups into other counts', () => {
    const skipped = Array.from({ length: 52 }, (_, index) => ({
      entityType: 'foods' as const,
      reason: `skip_${index}`,
      count: 1,
      samples: [sampleFromSourceId(String(index + 1), null, null)],
    }));
    const unmappedNutrients = Array.from({ length: 102 }, (_, index) => ({
      sourceCode: `N${index}`,
      count: 1,
    }));
    const bounded = boundReport({
      version: 1,
      complete: true,
      failedPhase: null,
      entities: emptyEntityCountMap(),
      skipped,
      skippedOtherCount: 0,
      rejected: [],
      rejectedOtherCount: 0,
      unmappedNutrients,
      unmappedNutrientsOtherCount: 0,
      durations: {
        readingMs: 1,
        stagingMs: 1,
        validatingMs: 1,
        writingMs: 1,
        purgingMs: 1,
        downloadingMs: null,
        extractingMs: null,
        totalMs: 5,
      },
    });
    expect(bounded.skipped).toHaveLength(50);
    expect(bounded.skippedOtherCount).toBe(2);
    expect(bounded.unmappedNutrients).toHaveLength(100);
    expect(bounded.unmappedNutrientsOtherCount).toBe(2);
  });
});
