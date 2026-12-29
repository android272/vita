/**
 * A few USDA-shaped rows for tests. These are not a USDA download.
 * Columns match the bulk CSV files the loader accepts.
 */
export function usdaFixtureFiles(): Record<string, string> {
  return {
    'food.csv': [
      'fdc_id,data_type,description,food_category_id,publication_date,market_country',
      '321358,foundation_food,"Hummus, commercial",16,2019-04-01,US',
      '167512,sr_legacy_food,"Milk, whole, 3.25% milkfat",1,2018-04-01,',
      '555001,branded_food,"BANANA CHIPS",16,2020-01-01,US',
      '777001,sample_food,"HUMMUS, SABRA CLASSIC",16,2019-04-01,',
    ].join('\n'),
    'nutrient.csv': [
      'id,name,unit_name,nutrient_nbr,rank',
      '1008,Energy,KCAL,208,300',
      '1003,Protein,G,203,600',
      '1005,"Carbohydrate, by difference",G,205,1110',
    ].join('\n'),
    'food_nutrient.csv': [
      'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
      '1,321358,1008,166,1,1,,,,,',
      '2,321358,1003,7.90,1,1,,,,,',
      '3,321358,1005,,1,1,,,,,',
      '4,167512,1008,61,1,1,,,,,',
      '5,167512,1003,3.15,1,1,,,,,',
      '6,555001,1008,400,1,1,,,,,',
      '7,777001,1008,10,1,1,,,,,',
    ].join('\n'),
    'food_portion.csv': [
      'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
      '10,321358,1,2.0,1001,,,33.90,21,,',
      '11,321358,2,1,1000,,,246,4,,',
      '12,167512,1,1,9999,,"1 cup",244,1,,',
      '13,555001,1,1,9999,,package,28,1,,',
      '14,777001,1,,,,0,,,,',
    ].join('\n'),
    'measure_unit.csv': [
      'id,name',
      '1000,cup',
      '1001,tablespoon',
      '9999,undetermined',
    ].join('\n'),
    'food_category.csv': [
      'id,code,description',
      '1,0100,Dairy and Egg Products',
      '16,1600,Legumes and Legume Products',
    ].join('\n'),
    'branded_food.csv': [
      'fdc_id,brand_owner,brand_name,subbrand_name,gtin_upc,ingredients,not_a_significant_source_of,serving_size,serving_size_unit,household_serving_fulltext,branded_food_category,data_source,package_weight,modified_date,available_date,market_country,discontinued_date,preparation_state_code,trade_channel,short_description,material_code',
      [
        '555001',
        'Nice Co',
        'Nice Bananas',
        '',
        '000123',
        'Bananas',
        '',
        '28',
        'g',
        '1 package',
        'Snacks',
        'LI',
        '',
        '',
        '',
        'US',
        '',
        '',
        '',
        '',
        'M-9',
      ].join(','),
    ].join('\n'),
  };
}

/** food.csv without the required description column. */
export function usdaFixtureMissingDescription(): Record<string, string> {
  const files = usdaFixtureFiles();
  files['food.csv'] = [
    'fdc_id,data_type,food_category_id,publication_date',
    '9000999,foundation_food,16,2019-04-01',
  ].join('\n');
  return files;
}

/**
 * Enough foundation foods that staging and catalog writes span more than
 * one USDA batch. Each food has one calorie row.
 */
export function usdaFixtureManyFoods(
  foodCount: number,
): Record<string, string> {
  if (!Number.isInteger(foodCount) || foodCount < 1) {
    throw new Error('usdaFixtureManyFoods needs a positive food count.');
  }
  const foods = [
    'fdc_id,data_type,description,food_category_id,publication_date',
  ];
  const foodNutrients = [
    'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
  ];
  const portions = [
    'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
  ];
  for (let index = 0; index < foodCount; index += 1) {
    const fdcId = String(9_100_001 + index);
    foods.push(`${fdcId},foundation_food,"Batch food ${fdcId}",16,2019-04-01`);
    foodNutrients.push(
      `${index + 1},${fdcId},1008,${100 + (index % 50)},1,1,,,,,`,
    );
    portions.push(`${index + 1},${fdcId},1,1,1000,,,100,1,,`);
  }
  return {
    'food.csv': foods.join('\n'),
    'nutrient.csv': [
      'id,name,unit_name,nutrient_nbr,rank',
      '1008,Energy,KCAL,208,300',
    ].join('\n'),
    'food_nutrient.csv': foodNutrients.join('\n'),
    'food_portion.csv': portions.join('\n'),
    'measure_unit.csv': ['id,name', '1000,cup'].join('\n'),
    'food_category.csv': [
      'id,code,description',
      '16,1600,Legumes and Legume Products',
    ].join('\n'),
  };
}

/**
 * Two foundation foods. The second nutrient amount is not a number.
 * Translation must reject the whole import.
 */
export function usdaFixtureBadAmount(): Record<string, string> {
  const files = usdaFixtureFiles();
  files['food.csv'] = [
    'fdc_id,data_type,description,food_category_id,publication_date',
    '9000101,foundation_food,"Valid first food",16,2019-04-01',
    '9000102,foundation_food,"Broken second food",16,2019-04-01',
  ].join('\n');
  files['food_nutrient.csv'] = [
    'id,fdc_id,nutrient_id,amount,data_points,derivation_id,min,max,median,footnote,min_year_acquired',
    '101,9000101,1008,10,1,1,,,,,',
    '102,9000102,1008,nope,1,1,,,,,',
  ].join('\n');
  files['food_portion.csv'] = [
    'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight,data_points,footnote,min_year_acquired',
    '201,9000101,1,1,1000,,,100,1,,',
    '202,9000102,1,1,1000,,,100,1,,',
  ].join('\n');
  delete files['branded_food.csv'];
  return files;
}
