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
      {
        code: 'calories',
        name: 'Calories',
        unit: 'kcal',
        usdaId: '1008',
        displayTier: 'core',
        parentCode: null,
        displayOrder: 10,
        legacyCodes: ['208', '957', '958'],
      },
      {
        code: 'protein',
        name: 'Protein',
        unit: 'g',
        usdaId: '1003',
        displayTier: 'core',
        parentCode: null,
        displayOrder: 60,
        legacyCodes: ['203'],
      },
    ]);
    const hummus = plan.foods[0];
    expect(hummus).toMatchObject({
      sourceId: '321358',
      name: 'Hummus, commercial',
      category: 'Legumes and Legume Products',
      brand: null,
    });
    expect(hummus?.nutrients).toEqual([
      { code: 'calories', amountPer100g: '166' },
      { code: 'protein', amountPer100g: '7.9' },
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
      { code: 'calories', amountPer100g: '0.000563' },
      { code: 'protein', amountPer100g: '15.651163' },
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

  it('prefers USDA 208 calories, then 957, then 958, without Atwater rows', () => {
    const only208 = caloriePlan({
      nutrients: ['1008,Energy,KCAL,208,300'],
      amounts: ['1,321358,1008,166,1,1,,,,,'],
    });
    expect(only208.foods[0]?.nutrients).toEqual([
      { code: 'calories', amountPer100g: '166' },
    ]);
    expect(only208.nutrients.map((row) => row.code)).toEqual(['calories']);

    const fallback957 = caloriePlan({
      nutrients: [
        '2047,Energy (Atwater General Factors),KCAL,957,280',
        '2048,Energy (Atwater Specific Factors),KCAL,958,290',
      ],
      amounts: ['1,321358,2048,90,1,1,,,,,', '2,321358,2047,80,1,1,,,,,'],
    });
    expect(fallback957.foods[0]?.nutrients).toEqual([
      { code: 'calories', amountPer100g: '80' },
    ]);
    expect(fallback957.nutrients.map((row) => row.code)).toEqual(['calories']);

    const fallback958 = caloriePlan({
      nutrients: ['2048,Energy (Atwater Specific Factors),KCAL,958,290'],
      amounts: ['1,321358,2048,70,1,1,,,,,'],
    });
    expect(fallback958.foods[0]?.nutrients).toEqual([
      { code: 'calories', amountPer100g: '70' },
    ]);

    const prefer208 = caloriePlan({
      nutrients: [
        '1008,Energy,KCAL,208,300',
        '2047,Energy (Atwater General Factors),KCAL,957,280',
        '2048,Energy (Atwater Specific Factors),KCAL,958,290',
      ],
      amounts: [
        '1,321358,2047,80,1,1,,,,,',
        '2,321358,1008,166,1,1,,,,,',
        '3,321358,2048,70,1,1,,,,,',
      ],
    });
    expect(prefer208.foods[0]?.nutrients).toEqual([
      { code: 'calories', amountPer100g: '166' },
    ]);
    expect(prefer208.nutrients).toHaveLength(1);
  });

  it('keeps retinol and beta-carotene as separate rows under Vitamin A (RAE)', () => {
    const files = usdaFixtureFiles();
    files['food.csv'] = [
      'fdc_id,data_type,description,food_category_id,publication_date',
      '321358,foundation_food,"Hummus, commercial",16,2019-04-01',
    ].join('\n');
    files['nutrient.csv'] = [
      'id,name,unit_name,nutrient_nbr,rank',
      '1105,Retinol,UG,319,7430',
      '1107,"Carotene, beta",UG,321,7440',
    ].join('\n');
    files['food_nutrient.csv'] = [
      'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
      '1,321358,1105,12,1,1,,,,,',
      '2,321358,1107,34,1,1,,,,,',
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
      { code: 'retinol', amountPer100g: '12' },
      { code: 'beta_carotene', amountPer100g: '34' },
    ]);
    expect(plan.nutrients.map((row) => row.code)).toEqual([
      'vitamin_a_rae',
      'retinol',
      'beta_carotene',
    ]);
    expect(plan.nutrients.find((row) => row.code === 'retinol')).toMatchObject({
      name: 'Retinol (preformed)',
      unit: 'mcg',
      displayTier: 'detailed',
      parentCode: 'vitamin_a_rae',
    });
    expect(
      plan.nutrients.find((row) => row.code === 'beta_carotene'),
    ).toMatchObject({
      name: 'Beta-carotene',
      unit: 'mcg',
      parentCode: 'vitamin_a_rae',
    });
    expect(
      plan.nutrients.find((row) => row.code === 'vitamin_a_rae'),
    ).toMatchObject({
      name: 'Vitamin A (RAE)',
      unit: 'mcg',
      displayTier: 'vitamin_mineral',
    });
  });

  it('keeps unmapped USDA nutrients with normalized units and the detailed tier', () => {
    const files = usdaFixtureFiles();
    files['food.csv'] = [
      'fdc_id,data_type,description,food_category_id,publication_date',
      '321358,foundation_food,"Hummus, commercial",16,2019-04-01',
    ].join('\n');
    files['nutrient.csv'] = [
      'id,name,unit_name,nutrient_nbr,rank',
      '1001,Solids,G,201,200',
    ].join('\n');
    files['food_nutrient.csv'] = [
      'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
      '1,321358,1001,40.5,1,1,,,,,',
    ].join('\n');
    files['food_portion.csv'] = [
      'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
    ].join('\n');
    delete files['branded_food.csv'];
    const plan = buildUsdaTranslationPlan(parseUsdaFiles(files), {
      includeBranded: false,
    });
    expect(plan.foods[0]?.nutrients).toEqual([
      { code: '201', amountPer100g: '40.5' },
    ]);
    expect(plan.nutrients).toEqual([
      {
        code: '201',
        name: 'Solids',
        unit: 'g',
        usdaId: '1001',
        displayTier: 'detailed',
        parentCode: null,
        displayOrder: 20200,
        legacyCodes: ['201'],
      },
    ]);
  });
});

function caloriePlan(input: {
  nutrients: string[];
  amounts: string[];
}): ReturnType<typeof buildUsdaTranslationPlan> {
  const files = usdaFixtureFiles();
  files['food.csv'] = [
    'fdc_id,data_type,description,food_category_id,publication_date',
    '321358,foundation_food,"Hummus, commercial",16,2019-04-01',
  ].join('\n');
  files['nutrient.csv'] = [
    'id,name,unit_name,nutrient_nbr,rank',
    ...input.nutrients,
  ].join('\n');
  files['food_nutrient.csv'] = [
    'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
    ...input.amounts,
  ].join('\n');
  files['food_portion.csv'] = [
    'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
  ].join('\n');
  delete files['branded_food.csv'];
  return buildUsdaTranslationPlan(parseUsdaFiles(files), {
    includeBranded: false,
  });
}
