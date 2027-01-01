import { describe, expect, it } from 'vitest';
import { parseNutritionImportReport } from './nutrition-import-response.js';

const url = 'http://vita.test/nutrition/imports/1';

function emptyCounts() {
  return {
    read: 0,
    staged: 0,
    imported: 0,
    updated: 0,
    skipped: 0,
    rejected: 0,
  };
}

function validReport() {
  return {
    version: 1,
    complete: true,
    failedPhase: null,
    entities: {
      foods: { ...emptyCounts(), read: 2, staged: 2, imported: 2 },
      nutrientDefinitions: emptyCounts(),
      foodNutrients: emptyCounts(),
      portions: emptyCounts(),
      referenceData: emptyCounts(),
    },
    skipped: [
      {
        entityType: 'foods',
        reason: 'branded_excluded',
        count: 1,
        samples: [{ sourceId: '555001', fileName: null, rowNumber: null }],
      },
    ],
    skippedOtherCount: 0,
    rejected: [],
    rejectedOtherCount: 0,
    unmappedNutrients: [],
    unmappedNutrientsOtherCount: 0,
    durations: {
      readingMs: 1,
      stagingMs: 2,
      validatingMs: 3,
      writingMs: 4,
      purgingMs: 5,
      downloadingMs: null,
      extractingMs: null,
      totalMs: 15,
    },
  };
}

describe('parseNutritionImportReport', () => {
  it('accepts a versioned summary with sample ids', () => {
    expect(parseNutritionImportReport(validReport(), url, 200)).toMatchObject({
      version: 1,
      complete: true,
      skipped: [{ reason: 'branded_excluded', count: 1 }],
    });
  });

  it('rejects a report that stores more than five samples', () => {
    const report = validReport();
    report.skipped[0]!.samples = [
      { sourceId: '1', fileName: null, rowNumber: null },
      { sourceId: '2', fileName: null, rowNumber: null },
      { sourceId: '3', fileName: null, rowNumber: null },
      { sourceId: '4', fileName: null, rowNumber: null },
      { sourceId: '5', fileName: null, rowNumber: null },
      { sourceId: '6', fileName: null, rowNumber: null },
    ];
    expect(() => parseNutritionImportReport(report, url, 200)).toThrow(
      /samples exceed/,
    );
  });
});
