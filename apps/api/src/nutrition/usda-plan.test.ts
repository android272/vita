import { describe, expect, it } from 'vitest';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { parseUsdaFiles } from './usda-layout.js';
import { buildUsdaTranslationPlan } from './usda-plan.js';
import { usdaFixtureBadAmount, usdaFixtureFiles } from './usda-fixture.js';

describe('USDA translation plan', () => {
  const rows = parseUsdaFiles(usdaFixtureFiles());

  it('writes foundation and SR Legacy foods with FDC ids and skips branded by default', () => {
    const plan = buildUsdaTranslationPlan(rows, { includeBranded: false });
    expect(plan.foods.map((food) => food.sourceId)).toEqual([
      '321358',
      '167512',
    ]);
    expect(plan.nutrients).toEqual([
      { code: '203', name: 'Protein', unit: 'G', usdaId: '1003' },
      { code: '208', name: 'Energy', unit: 'KCAL', usdaId: '1008' },
    ]);
    const hummus = plan.foods[0];
    expect(hummus).toMatchObject({
      sourceId: '321358',
      name: 'Hummus, commercial',
      category: 'Legumes and Legume Products',
      brand: null,
    });
    expect(hummus?.nutrients).toEqual([
      { code: '208', amountPer100g: '166' },
      { code: '203', amountPer100g: '7.9' },
    ]);
    expect(hummus?.portions).toEqual([
      {
        position: 0,
        description: '2 tablespoon',
        gramWeight: '33.9',
        volumeAmount: '2',
        volumeUnit: 'tbsp',
      },
      {
        position: 1,
        description: '1 cup',
        gramWeight: '246',
        volumeAmount: '1',
        volumeUnit: 'cup',
      },
    ]);
    expect(plan.foods[1]?.portions).toEqual([
      {
        position: 0,
        description: '1 cup',
        gramWeight: '244',
        volumeAmount: null,
        volumeUnit: null,
      },
    ]);
  });

  it('includes branded foods only when asked, using brand_name', () => {
    const plan = buildUsdaTranslationPlan(rows, { includeBranded: true });
    const branded = plan.foods.find((food) => food.sourceId === '555001');
    expect(branded).toMatchObject({
      name: 'BANANA CHIPS',
      brand: 'Nice Bananas',
      category: 'Legumes and Legume Products',
    });
    expect(plan.foods.map((food) => food.sourceId)).not.toContain('777001');
  });

  it('builds the same plan when run again from the same rows', () => {
    const first = buildUsdaTranslationPlan(rows, { includeBranded: false });
    const second = buildUsdaTranslationPlan(rows, { includeBranded: false });
    expect(second).toEqual(first);
  });

  it('rejects a nutrient amount that is not a number and returns no plan', () => {
    const bad = parseUsdaFiles(usdaFixtureBadAmount());
    expect(() =>
      buildUsdaTranslationPlan(bad, { includeBranded: false }),
    ).toThrow(NutritionIngestionError);
    expect(() =>
      buildUsdaTranslationPlan(bad, { includeBranded: false }),
    ).toThrow(/9000102 nutrient 208 amount/);
  });
});
