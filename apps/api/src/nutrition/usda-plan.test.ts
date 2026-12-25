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

  it('expands scientific notation, rounds extra decimals, and skips negative nutrient amounts', () => {
    const files = usdaFixtureFiles();
    files['food.csv'] = [
      'fdc_id,data_type,description,food_category_id,publication_date',
      '321358,foundation_food,"Hummus, commercial",16,2019-04-01',
    ].join('\n');
    files['food_nutrient.csv'] = [
      'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
      '1,321358,1008,5.625E-4,1,1,,,,,',
      '2,321358,1003,15.6511625,1,1,,,,,',
      '3,321358,1005,-0.0602,1,1,,,,,',
    ].join('\n');
    files['food_portion.csv'] = [
      'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
      '10,321358,1,2.0,1001,,,33.90,21,,',
    ].join('\n');
    delete files['branded_food.csv'];
    const plan = buildUsdaTranslationPlan(parseUsdaFiles(files), {
      includeBranded: false,
    });
    expect(plan.foods[0]?.nutrients).toEqual([
      { code: '208', amountPer100g: '0.000563' },
      { code: '203', amountPer100g: '15.651163' },
    ]);
  });

  it('still rejects a negative or invalid portion gram_weight', () => {
    const files = usdaFixtureFiles();
    files['food.csv'] = [
      'fdc_id,data_type,description,food_category_id,publication_date',
      '321358,foundation_food,"Hummus, commercial",16,2019-04-01',
    ].join('\n');
    files['food_nutrient.csv'] = [
      'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
      '1,321358,1008,166,1,1,,,,,',
    ].join('\n');
    files['food_portion.csv'] = [
      'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
      '10,321358,1,2.0,1001,,, -1,21,,',
    ].join('\n');
    delete files['branded_food.csv'];
    expect(() =>
      buildUsdaTranslationPlan(parseUsdaFiles(files), {
        includeBranded: false,
      }),
    ).toThrow(/gram_weight/);

    files['food_portion.csv'] = [
      'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
      '10,321358,1,2.0,1001,,,5.625E-4,21,,',
    ].join('\n');
    expect(() =>
      buildUsdaTranslationPlan(parseUsdaFiles(files), {
        includeBranded: false,
      }),
    ).toThrow(/gram_weight/);
  });
});
