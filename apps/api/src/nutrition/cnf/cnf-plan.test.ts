import { describe, expect, it } from 'vitest';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import { cnfFixtureFiles, cnfFixtureMissingColumn } from './cnf-fixture.js';
import { decodeCnfBytes } from './cnf-encoding.js';
import { parseCnfFiles } from './cnf-layout.js';
import { inspectCnfTranslation } from './cnf-import-report.js';
import { buildCnfTranslationPlan, cnfVolumeForMeasure } from './cnf-plan.js';

describe('CNF translation plan', () => {
  const rows = parseCnfFiles(stripBom(cnfFixtureFiles()));

  it('maps English names, French descriptions, and keeps CNF foods separate', () => {
    const plan = buildCnfTranslationPlan(rows);
    expect(plan.source).toBe('CNF');
    expect(plan.foods.map((food) => food.sourceId)).toEqual(['10', '12']);
    expect(plan.foods[0]).toMatchObject({
      sourceId: '10',
      name: 'Cheese souffle',
      description: null,
      category: 'Mixed Dishes',
      brand: null,
      scientificName: null,
    });
  });

  it('prefers kilocalories and vitamin D micrograms, and converts fallbacks', () => {
    const plan = buildCnfTranslationPlan(rows);
    const souffle = plan.foods[0];
    expect(souffle?.nutrients).toEqual(
      expect.arrayContaining([
        { code: 'calories', amountPer100g: '221' },
        { code: 'energy_kj', amountPer100g: '925' },
        { code: 'vitamin_d', amountPer100g: '1' },
        { code: 'vitamin_d_iu', amountPer100g: '40' },
        { code: 'retinol', amountPer100g: '12' },
        { code: 'beta_carotene', amountPer100g: '4' },
        { code: 'folate_total', amountPer100g: '20' },
        { code: 'folic_acid', amountPer100g: '5' },
        { code: 'food_folate', amountPer100g: '15' },
        { code: 'folate_dfe', amountPer100g: '23' },
        { code: 'CNF-260', amountPer100g: '0.12' },
      ]),
    );
    const oil = plan.foods[1];
    expect(oil?.nutrients).toEqual(
      expect.arrayContaining([
        { code: 'calories', amountPer100g: '884.321224' },
        { code: 'energy_kj', amountPer100g: '3700' },
        { code: 'vitamin_d', amountPer100g: '2' },
        { code: 'vitamin_d_iu', amountPer100g: '80' },
      ]),
    );
  });

  it('writes type 6 portions, volumes, and skips refuse and yield', () => {
    const plan = buildCnfTranslationPlan(rows);
    expect(plan.foods[0]?.portions).toEqual([
      {
        position: 0,
        description: '100 ml',
        gramWeight: '40.152',
        volumeAmount: '100',
        volumeUnit: 'mL',
      },
      {
        position: 1,
        description: '250 ml',
        gramWeight: '100.38',
        volumeAmount: '250',
        volumeUnit: 'mL',
      },
    ]);
    expect(plan.foods[1]?.portions).toEqual([
      {
        position: 0,
        description: '1 pudding cup',
        gramWeight: '250',
        volumeAmount: null,
        volumeUnit: null,
      },
    ]);
    expect(cnfVolumeForMeasure('1 can (355 ml)')).toBeNull();
    expect(cnfVolumeForMeasure('2 Tablespoon')).toEqual({
      amount: '2',
      unit: 'tbsp',
    });
  });

  it('reports skipped, rejected, and unmapped rows', () => {
    const inspection = inspectCnfTranslation(rows);
    expect(inspection.rejected).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityType: 'foods',
          reason: 'missing_value',
        }),
        expect.objectContaining({
          entityType: 'foodNutrients',
          reason: 'missing_reference',
        }),
        expect.objectContaining({
          entityType: 'portions',
          reason: 'non_positive_weight',
        }),
        expect.objectContaining({
          entityType: 'portions',
          reason: 'missing_reference',
        }),
      ]),
    );
    expect(inspection.skipped).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityType: 'foodNutrients',
          reason: 'missing_value',
        }),
        expect.objectContaining({
          entityType: 'foodNutrients',
          reason: 'negative_amount',
        }),
        expect.objectContaining({
          entityType: 'portions',
          reason: 'refuse_measure',
        }),
        expect.objectContaining({
          entityType: 'portions',
          reason: 'yield_measure',
        }),
      ]),
    );
    expect(inspection.unmappedCodes).toEqual(
      expect.arrayContaining([{ sourceCode: '260', count: 1 }]),
    );
  });

  it('fails when a required column is missing', () => {
    expect(() => parseCnfFiles(stripBom(cnfFixtureMissingColumn()))).toThrow(
      NutritionIngestionError,
    );
    expect(() => parseCnfFiles(stripBom(cnfFixtureMissingColumn()))).toThrow(
      /missing required column "Food_Description_EN"/,
    );
  });

  it('decodes UTF-8 with a BOM and windows-1252 bytes', () => {
    const utf8 = Buffer.from('\uFEFFFood_Code\n10\n', 'utf8');
    expect(decodeCnfBytes(utf8, 'utf-8', 'Food_Name.csv')).toBe(
      'Food_Code\n10\n',
    );
    const legacy = Buffer.from([0x53, 0x6f, 0x75, 0x66, 0x66, 0x6c, 0xe9]);
    expect(decodeCnfBytes(legacy, 'windows-1252', 'Food_Name.csv')).toBe(
      'Soufflé',
    );
    expect(() => decodeCnfBytes(legacy, 'utf-8', 'Food_Name.csv')).toThrow(
      /not valid utf-8/,
    );
  });
});

function stripBom(files: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [name, text] of Object.entries(files)) {
    next[name] = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }
  return next;
}
