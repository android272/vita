import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { parseUsdaFiles } from './usda-layout.js';
import {
  usdaFixtureFiles,
  usdaFixtureMissingDescription,
} from './usda-fixture.js';

describe('USDA staging layout', () => {
  it('reads the fixture in USDA columns, including a quoted comma', () => {
    const rows = parseUsdaFiles(usdaFixtureFiles());
    const hummus = rows.foods.find((food) => food.fdcId === '321358');
    expect(hummus).toMatchObject({
      fdcId: '321358',
      dataType: 'foundation_food',
      description: 'Hummus, commercial',
      foodCategoryId: '16',
      publicationDate: '2019-04-01',
      marketCountry: 'US',
      tradeChannel: null,
      microbeData: null,
    });
    const milk = rows.foods.find((food) => food.fdcId === '167512');
    expect(milk?.marketCountry).toBeNull();
    expect(milk?.description).toBe('Milk, whole, 3.25% milkfat');
    expect(rows.nutrients.map((row) => row.nutrientNbr)).toEqual([
      '208',
      '203',
      '205',
    ]);
    expect(rows.brandedFoods[0]).toMatchObject({
      fdcId: '555001',
      brandName: 'Nice Bananas',
      materialCode: 'M-9',
    });
    const blank = rows.foodNutrients.find((row) => row.usdaId === '3');
    expect(blank?.amount).toBeNull();
  });

  it('stops when a required USDA column is missing', () => {
    expect(() => parseUsdaFiles(usdaFixtureMissingDescription())).toThrow(
      NutritionIngestionError,
    );
    expect(() => parseUsdaFiles(usdaFixtureMissingDescription())).toThrow(
      'USDA food.csv is missing required column "description".',
    );
  });

  it('stops when the file has a column this layout does not accept', () => {
    const files = usdaFixtureFiles();
    files['food_nutrient.csv'] = files['food_nutrient.csv']!.replace(
      'min_year_acquired',
      'min_year_acquired,loq',
    );
    const lines = files['food_nutrient.csv'].split('\n');
    files['food_nutrient.csv'] = lines
      .map((line, index) => (index === 0 ? line : `${line},`))
      .join('\n');
    expect(() => parseUsdaFiles(files)).toThrow(
      'USDA food_nutrient.csv has unknown column "loq".',
    );
  });

  it('stops when a required file is missing or the file name is unknown', () => {
    const files = usdaFixtureFiles();
    delete files['nutrient.csv'];
    expect(() => parseUsdaFiles(files)).toThrow(
      'USDA file "nutrient.csv" is required.',
    );
    expect(() =>
      parseUsdaFiles({ ...usdaFixtureFiles(), 'microbe.csv': 'id\n1\n' }),
    ).toThrow(
      'USDA file "microbe.csv" is not part of the layout this loader accepts.',
    );
  });

  it('does not reference a network host', () => {
    const directory = fileURLToPath(new URL('.', import.meta.url));
    const names = readdirSync(directory).filter(
      (name) =>
        name.endsWith('.ts') &&
        !name.endsWith('.test.ts') &&
        name !== 'usda-datasets.ts' &&
        name !== 'usda-download.ts' &&
        name !== 'usda-acquire.service.ts',
    );
    const source = names
      .map((name) => readFileSync(join(directory, name), 'utf8'))
      .join('\n');
    expect(source).not.toMatch(/fdc\.nal\.usda\.gov|https?:\/\/|\bfetch\s*\(/);
  });
});
