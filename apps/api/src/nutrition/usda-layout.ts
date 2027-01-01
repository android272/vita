import { parseCsv } from './csv.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';

/**
 * USDA FoodData Central CSV columns this loader accepts.
 *
 * Required columns must be present. Known optional columns are stored when
 * the file has them and are null when it does not. Any other column is an
 * unknown layout and stops the load. Foundation and SR Legacy downloads omit
 * market_country, trade_channel, and microbe_data. The full download includes
 * them. branded_food.csv material_code is optional for the same reason.
 *
 * Headers were taken from the December 2025 foundation download, the April
 * 2018 SR Legacy download, and the October 2026 full/branded download.
 */

const FOOD_COLUMNS = {
  required: [
    'fdc_id',
    'data_type',
    'description',
    'food_category_id',
    'publication_date',
  ],
  optional: ['market_country', 'trade_channel', 'microbe_data'],
} as const;

const NUTRIENT_COLUMNS = {
  required: ['id', 'name', 'unit_name', 'nutrient_nbr', 'rank'],
  optional: [],
} as const;

const FOOD_NUTRIENT_COLUMNS = {
  required: [
    'id',
    'fdc_id',
    'nutrient_id',
    'amount',
    'data_points',
    'derivation_id',
    'min',
    'max',
    'median',
    'footnote',
    'min_year_acquired',
  ],
  optional: [],
} as const;

const FOOD_PORTION_COLUMNS = {
  required: [
    'id',
    'fdc_id',
    'seq_num',
    'amount',
    'measure_unit_id',
    'portion_description',
    'modifier',
    'gram_weight',
    'data_points',
    'footnote',
    'min_year_acquired',
  ],
  optional: [],
} as const;

const MEASURE_UNIT_COLUMNS = {
  required: ['id', 'name'],
  optional: [],
} as const;

const FOOD_CATEGORY_COLUMNS = {
  required: ['id', 'code', 'description'],
  optional: [],
} as const;

const BRANDED_FOOD_COLUMNS = {
  required: [
    'fdc_id',
    'brand_owner',
    'brand_name',
    'subbrand_name',
    'gtin_upc',
    'ingredients',
    'not_a_significant_source_of',
    'serving_size',
    'serving_size_unit',
    'household_serving_fulltext',
    'branded_food_category',
    'data_source',
    'package_weight',
    'modified_date',
    'available_date',
    'market_country',
    'discontinued_date',
    'preparation_state_code',
    'trade_channel',
    'short_description',
  ],
  optional: ['material_code'],
} as const;

export const USDA_REQUIRED_FILES = [
  'food.csv',
  'nutrient.csv',
  'food_nutrient.csv',
  'food_portion.csv',
  'measure_unit.csv',
  'food_category.csv',
] as const;

export const USDA_OPTIONAL_FILES = ['branded_food.csv'] as const;

const FILE_COLUMNS: Record<
  string,
  { readonly required: readonly string[]; readonly optional: readonly string[] }
> = {
  'food.csv': FOOD_COLUMNS,
  'nutrient.csv': NUTRIENT_COLUMNS,
  'food_nutrient.csv': FOOD_NUTRIENT_COLUMNS,
  'food_portion.csv': FOOD_PORTION_COLUMNS,
  'measure_unit.csv': MEASURE_UNIT_COLUMNS,
  'food_category.csv': FOOD_CATEGORY_COLUMNS,
  'branded_food.csv': BRANDED_FOOD_COLUMNS,
};

const INTEGER_ID = /^[0-9]{1,20}$/;

export interface UsdaFoodRow {
  fdcId: string;
  dataType: string;
  description: string;
  foodCategoryId: string | null;
  publicationDate: string | null;
  marketCountry: string | null;
  tradeChannel: string | null;
  microbeData: string | null;
}

export interface UsdaNutrientRow {
  usdaId: string;
  name: string;
  unitName: string;
  nutrientNbr: string | null;
  rank: string | null;
}

export interface UsdaFoodNutrientRow {
  usdaId: string;
  fdcId: string;
  nutrientId: string;
  amount: string | null;
  dataPoints: string | null;
  derivationId: string | null;
  min: string | null;
  max: string | null;
  median: string | null;
  footnote: string | null;
  minYearAcquired: string | null;
}

export interface UsdaFoodPortionRow {
  usdaId: string;
  fdcId: string;
  seqNum: string | null;
  amount: string | null;
  measureUnitId: string | null;
  portionDescription: string | null;
  modifier: string | null;
  gramWeight: string | null;
  dataPoints: string | null;
  footnote: string | null;
  minYearAcquired: string | null;
}

export interface UsdaMeasureUnitRow {
  usdaId: string;
  name: string;
}

export interface UsdaFoodCategoryRow {
  usdaId: string;
  code: string | null;
  description: string;
}

export interface UsdaBrandedFoodRow {
  fdcId: string;
  brandOwner: string | null;
  brandName: string | null;
  subbrandName: string | null;
  gtinUpc: string | null;
  ingredients: string | null;
  notASignificantSourceOf: string | null;
  servingSize: string | null;
  servingSizeUnit: string | null;
  householdServingFulltext: string | null;
  brandedFoodCategory: string | null;
  dataSource: string | null;
  packageWeight: string | null;
  modifiedDate: string | null;
  availableDate: string | null;
  marketCountry: string | null;
  discontinuedDate: string | null;
  preparationStateCode: string | null;
  tradeChannel: string | null;
  shortDescription: string | null;
  materialCode: string | null;
}

export interface UsdaStagingRows {
  foods: UsdaFoodRow[];
  nutrients: UsdaNutrientRow[];
  foodNutrients: UsdaFoodNutrientRow[];
  foodPortions: UsdaFoodPortionRow[];
  measureUnits: UsdaMeasureUnitRow[];
  foodCategories: UsdaFoodCategoryRow[];
  brandedFoods: UsdaBrandedFoodRow[];
}

export interface UsdaColumnIndex {
  readonly indexByName: ReadonlyMap<string, number>;
  readonly width: number;
}

type ColumnIndex = UsdaColumnIndex;

/**
 * Read USDA CSV text in the source's own columns.
 * Throws before returning when a required file or column is missing,
 * a column is unknown, or a required cell is blank or duplicated.
 */
export function parseUsdaFiles(
  files: Readonly<Record<string, string>>,
): UsdaStagingRows {
  const unknown = Object.keys(files)
    .filter((name) => FILE_COLUMNS[name] === undefined)
    .sort((left, right) => left.localeCompare(right));
  if (unknown.length > 0) {
    throw new NutritionIngestionError(
      `USDA file "${unknown[0]}" is not part of the layout this loader accepts.`,
    );
  }
  for (const name of USDA_REQUIRED_FILES) {
    if (files[name] === undefined) {
      throw new NutritionIngestionError(`USDA file "${name}" is required.`);
    }
  }

  const foods = parseFoods(readFile('food.csv', files['food.csv'] ?? ''));
  const nutrients = parseNutrients(
    readFile('nutrient.csv', files['nutrient.csv'] ?? ''),
  );
  const foodNutrients = parseFoodNutrients(
    readFile('food_nutrient.csv', files['food_nutrient.csv'] ?? ''),
  );
  const foodPortions = parseFoodPortions(
    readFile('food_portion.csv', files['food_portion.csv'] ?? ''),
  );
  const measureUnits = parseMeasureUnits(
    readFile('measure_unit.csv', files['measure_unit.csv'] ?? ''),
  );
  const foodCategories = parseFoodCategories(
    readFile('food_category.csv', files['food_category.csv'] ?? ''),
  );
  const brandedText = files['branded_food.csv'];
  const brandedFoods =
    brandedText === undefined
      ? []
      : parseBrandedFoods(readFile('branded_food.csv', brandedText));

  return {
    foods,
    nutrients,
    foodNutrients,
    foodPortions,
    measureUnits,
    foodCategories,
    brandedFoods,
  };
}

function readFile(
  fileName: string,
  text: string,
): {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
} {
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'The CSV could not be parsed.';
    throw new NutritionIngestionError(
      `USDA ${fileName} could not be parsed: ${message}`,
    );
  }
  return {
    columns: columnIndex(fileName, parsed.headers),
    rows: parsed.rows,
  };
}

export function indexUsdaColumns(
  fileName: string,
  headers: readonly string[],
): UsdaColumnIndex {
  return columnIndex(fileName, headers);
}

function columnIndex(
  fileName: string,
  headers: readonly string[],
): ColumnIndex {
  const spec = FILE_COLUMNS[fileName];
  if (spec === undefined) {
    throw new NutritionIngestionError(
      `USDA file "${fileName}" is not part of the layout this loader accepts.`,
    );
  }
  const known = new Set<string>([...spec.required, ...spec.optional]);
  const indexByName = new Map<string, number>();
  for (const header of headers) {
    const name = header.trim();
    if (name === '') {
      throw new NutritionIngestionError(
        `USDA ${fileName} has an empty column name.`,
      );
    }
    if (indexByName.has(name)) {
      throw new NutritionIngestionError(
        `USDA ${fileName} lists column "${name}" more than once.`,
      );
    }
    if (!known.has(name)) {
      throw new NutritionIngestionError(
        `USDA ${fileName} has unknown column "${name}".`,
      );
    }
    indexByName.set(name, indexByName.size);
  }
  for (const name of spec.required) {
    if (!indexByName.has(name)) {
      throw new NutritionIngestionError(
        `USDA ${fileName} is missing required column "${name}".`,
      );
    }
  }
  return { indexByName, width: headers.length };
}

function cell(
  fileName: string,
  columns: ColumnIndex,
  row: readonly string[],
  rowNumber: number,
  column: string,
): string | null {
  if (row.length !== columns.width) {
    throw new NutritionIngestionError(
      `USDA ${fileName} row ${rowNumber} has ${row.length} values and the header has ${columns.width} columns.`,
    );
  }
  const index = columns.indexByName.get(column);
  if (index === undefined) {
    return null;
  }
  const value = row[index] ?? '';
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function requireCell(
  fileName: string,
  columns: ColumnIndex,
  row: readonly string[],
  rowNumber: number,
  column: string,
): string {
  const value = cell(fileName, columns, row, rowNumber, column);
  if (value === null) {
    throw new NutritionIngestionError(
      `USDA ${fileName} row ${rowNumber} column "${column}" is empty.`,
    );
  }
  return value;
}

function requireInteger(
  fileName: string,
  rowNumber: number,
  column: string,
  value: string,
): string {
  if (!INTEGER_ID.test(value)) {
    throw new NutritionIngestionError(
      `USDA ${fileName} row ${rowNumber} column "${column}" must be an integer. Found "${value}".`,
    );
  }
  return value;
}

function rememberId(
  fileName: string,
  column: string,
  seen: Set<string>,
  id: string,
): void {
  if (seen.has(id)) {
    throw new NutritionIngestionError(
      `USDA ${fileName} ${column} "${id}" is duplicated.`,
    );
  }
  seen.add(id);
}

function parseFoods(file: {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
}): UsdaFoodRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const rowNumber = index + 2;
    const fdcId = requireInteger(
      'food.csv',
      rowNumber,
      'fdc_id',
      requireCell('food.csv', file.columns, row, rowNumber, 'fdc_id'),
    );
    rememberId('food.csv', 'fdc_id', seen, fdcId);
    return {
      fdcId,
      dataType: requireCell(
        'food.csv',
        file.columns,
        row,
        rowNumber,
        'data_type',
      ),
      description: requireCell(
        'food.csv',
        file.columns,
        row,
        rowNumber,
        'description',
      ),
      foodCategoryId: optionalInteger(
        'food.csv',
        rowNumber,
        'food_category_id',
        cell('food.csv', file.columns, row, rowNumber, 'food_category_id'),
      ),
      publicationDate: cell(
        'food.csv',
        file.columns,
        row,
        rowNumber,
        'publication_date',
      ),
      marketCountry: cell(
        'food.csv',
        file.columns,
        row,
        rowNumber,
        'market_country',
      ),
      tradeChannel: cell(
        'food.csv',
        file.columns,
        row,
        rowNumber,
        'trade_channel',
      ),
      microbeData: cell(
        'food.csv',
        file.columns,
        row,
        rowNumber,
        'microbe_data',
      ),
    };
  });
}

function optionalInteger(
  fileName: string,
  rowNumber: number,
  column: string,
  value: string | null,
): string | null {
  if (value === null) {
    return null;
  }
  return requireInteger(fileName, rowNumber, column, value);
}

function parseNutrients(file: {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
}): UsdaNutrientRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const rowNumber = index + 2;
    const usdaId = requireInteger(
      'nutrient.csv',
      rowNumber,
      'id',
      requireCell('nutrient.csv', file.columns, row, rowNumber, 'id'),
    );
    rememberId('nutrient.csv', 'id', seen, usdaId);
    return {
      usdaId,
      name: requireCell('nutrient.csv', file.columns, row, rowNumber, 'name'),
      unitName: requireCell(
        'nutrient.csv',
        file.columns,
        row,
        rowNumber,
        'unit_name',
      ),
      nutrientNbr: cell(
        'nutrient.csv',
        file.columns,
        row,
        rowNumber,
        'nutrient_nbr',
      ),
      rank: cell('nutrient.csv', file.columns, row, rowNumber, 'rank'),
    };
  });
}

function parseFoodNutrients(file: {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
}): UsdaFoodNutrientRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const rowNumber = index + 2;
    const usdaId = requireInteger(
      'food_nutrient.csv',
      rowNumber,
      'id',
      requireCell('food_nutrient.csv', file.columns, row, rowNumber, 'id'),
    );
    rememberId('food_nutrient.csv', 'id', seen, usdaId);
    return {
      usdaId,
      fdcId: requireInteger(
        'food_nutrient.csv',
        rowNumber,
        'fdc_id',
        requireCell(
          'food_nutrient.csv',
          file.columns,
          row,
          rowNumber,
          'fdc_id',
        ),
      ),
      nutrientId: requireInteger(
        'food_nutrient.csv',
        rowNumber,
        'nutrient_id',
        requireCell(
          'food_nutrient.csv',
          file.columns,
          row,
          rowNumber,
          'nutrient_id',
        ),
      ),
      amount: cell('food_nutrient.csv', file.columns, row, rowNumber, 'amount'),
      dataPoints: cell(
        'food_nutrient.csv',
        file.columns,
        row,
        rowNumber,
        'data_points',
      ),
      derivationId: optionalInteger(
        'food_nutrient.csv',
        rowNumber,
        'derivation_id',
        cell(
          'food_nutrient.csv',
          file.columns,
          row,
          rowNumber,
          'derivation_id',
        ),
      ),
      min: cell('food_nutrient.csv', file.columns, row, rowNumber, 'min'),
      max: cell('food_nutrient.csv', file.columns, row, rowNumber, 'max'),
      median: cell('food_nutrient.csv', file.columns, row, rowNumber, 'median'),
      footnote: cell(
        'food_nutrient.csv',
        file.columns,
        row,
        rowNumber,
        'footnote',
      ),
      minYearAcquired: cell(
        'food_nutrient.csv',
        file.columns,
        row,
        rowNumber,
        'min_year_acquired',
      ),
    };
  });
}

function parseFoodPortions(file: {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
}): UsdaFoodPortionRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const rowNumber = index + 2;
    const usdaId = requireInteger(
      'food_portion.csv',
      rowNumber,
      'id',
      requireCell('food_portion.csv', file.columns, row, rowNumber, 'id'),
    );
    rememberId('food_portion.csv', 'id', seen, usdaId);
    return {
      usdaId,
      fdcId: requireInteger(
        'food_portion.csv',
        rowNumber,
        'fdc_id',
        requireCell('food_portion.csv', file.columns, row, rowNumber, 'fdc_id'),
      ),
      seqNum: cell('food_portion.csv', file.columns, row, rowNumber, 'seq_num'),
      amount: cell('food_portion.csv', file.columns, row, rowNumber, 'amount'),
      measureUnitId: optionalInteger(
        'food_portion.csv',
        rowNumber,
        'measure_unit_id',
        cell(
          'food_portion.csv',
          file.columns,
          row,
          rowNumber,
          'measure_unit_id',
        ),
      ),
      portionDescription: cell(
        'food_portion.csv',
        file.columns,
        row,
        rowNumber,
        'portion_description',
      ),
      modifier: cell(
        'food_portion.csv',
        file.columns,
        row,
        rowNumber,
        'modifier',
      ),
      gramWeight: cell(
        'food_portion.csv',
        file.columns,
        row,
        rowNumber,
        'gram_weight',
      ),
      dataPoints: cell(
        'food_portion.csv',
        file.columns,
        row,
        rowNumber,
        'data_points',
      ),
      footnote: cell(
        'food_portion.csv',
        file.columns,
        row,
        rowNumber,
        'footnote',
      ),
      minYearAcquired: cell(
        'food_portion.csv',
        file.columns,
        row,
        rowNumber,
        'min_year_acquired',
      ),
    };
  });
}

function parseMeasureUnits(file: {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
}): UsdaMeasureUnitRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const rowNumber = index + 2;
    const usdaId = requireInteger(
      'measure_unit.csv',
      rowNumber,
      'id',
      requireCell('measure_unit.csv', file.columns, row, rowNumber, 'id'),
    );
    rememberId('measure_unit.csv', 'id', seen, usdaId);
    return {
      usdaId,
      name: requireCell(
        'measure_unit.csv',
        file.columns,
        row,
        rowNumber,
        'name',
      ),
    };
  });
}

function parseFoodCategories(file: {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
}): UsdaFoodCategoryRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const rowNumber = index + 2;
    const usdaId = requireInteger(
      'food_category.csv',
      rowNumber,
      'id',
      requireCell('food_category.csv', file.columns, row, rowNumber, 'id'),
    );
    rememberId('food_category.csv', 'id', seen, usdaId);
    return {
      usdaId,
      code: cell('food_category.csv', file.columns, row, rowNumber, 'code'),
      description: requireCell(
        'food_category.csv',
        file.columns,
        row,
        rowNumber,
        'description',
      ),
    };
  });
}

function parseBrandedFoods(file: {
  columns: ColumnIndex;
  rows: readonly (readonly string[])[];
}): UsdaBrandedFoodRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const rowNumber = index + 2;
    const fdcId = requireInteger(
      'branded_food.csv',
      rowNumber,
      'fdc_id',
      requireCell('branded_food.csv', file.columns, row, rowNumber, 'fdc_id'),
    );
    rememberId('branded_food.csv', 'fdc_id', seen, fdcId);
    return {
      fdcId,
      brandOwner: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'brand_owner',
      ),
      brandName: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'brand_name',
      ),
      subbrandName: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'subbrand_name',
      ),
      gtinUpc: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'gtin_upc',
      ),
      ingredients: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'ingredients',
      ),
      notASignificantSourceOf: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'not_a_significant_source_of',
      ),
      servingSize: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'serving_size',
      ),
      servingSizeUnit: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'serving_size_unit',
      ),
      householdServingFulltext: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'household_serving_fulltext',
      ),
      brandedFoodCategory: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'branded_food_category',
      ),
      dataSource: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'data_source',
      ),
      packageWeight: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'package_weight',
      ),
      modifiedDate: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'modified_date',
      ),
      availableDate: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'available_date',
      ),
      marketCountry: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'market_country',
      ),
      discontinuedDate: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'discontinued_date',
      ),
      preparationStateCode: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'preparation_state_code',
      ),
      tradeChannel: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'trade_channel',
      ),
      shortDescription: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'short_description',
      ),
      materialCode: cell(
        'branded_food.csv',
        file.columns,
        row,
        rowNumber,
        'material_code',
      ),
    };
  });
}

export function usdaCsvCell(
  fileName: string,
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
  column: string,
): string | null {
  return cell(fileName, columns, row, rowNumber, column);
}

export function parseUsdaFoodRow(
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
): UsdaFoodRow {
  return {
    fdcId: requireInteger(
      'food.csv',
      rowNumber,
      'fdc_id',
      requireCell('food.csv', columns, row, rowNumber, 'fdc_id'),
    ),
    dataType: requireCell('food.csv', columns, row, rowNumber, 'data_type'),
    description: requireCell(
      'food.csv',
      columns,
      row,
      rowNumber,
      'description',
    ),
    foodCategoryId: optionalInteger(
      'food.csv',
      rowNumber,
      'food_category_id',
      cell('food.csv', columns, row, rowNumber, 'food_category_id'),
    ),
    publicationDate: cell(
      'food.csv',
      columns,
      row,
      rowNumber,
      'publication_date',
    ),
    marketCountry: cell('food.csv', columns, row, rowNumber, 'market_country'),
    tradeChannel: cell('food.csv', columns, row, rowNumber, 'trade_channel'),
    microbeData: cell('food.csv', columns, row, rowNumber, 'microbe_data'),
  };
}

export function parseUsdaNutrientRow(
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
): UsdaNutrientRow {
  return {
    usdaId: requireInteger(
      'nutrient.csv',
      rowNumber,
      'id',
      requireCell('nutrient.csv', columns, row, rowNumber, 'id'),
    ),
    name: requireCell('nutrient.csv', columns, row, rowNumber, 'name'),
    unitName: requireCell('nutrient.csv', columns, row, rowNumber, 'unit_name'),
    nutrientNbr: cell('nutrient.csv', columns, row, rowNumber, 'nutrient_nbr'),
    rank: cell('nutrient.csv', columns, row, rowNumber, 'rank'),
  };
}

export function parseUsdaFoodNutrientRow(
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
): UsdaFoodNutrientRow {
  return {
    usdaId: requireInteger(
      'food_nutrient.csv',
      rowNumber,
      'id',
      requireCell('food_nutrient.csv', columns, row, rowNumber, 'id'),
    ),
    fdcId: requireInteger(
      'food_nutrient.csv',
      rowNumber,
      'fdc_id',
      requireCell('food_nutrient.csv', columns, row, rowNumber, 'fdc_id'),
    ),
    nutrientId: requireInteger(
      'food_nutrient.csv',
      rowNumber,
      'nutrient_id',
      requireCell('food_nutrient.csv', columns, row, rowNumber, 'nutrient_id'),
    ),
    amount: cell('food_nutrient.csv', columns, row, rowNumber, 'amount'),
    dataPoints: cell(
      'food_nutrient.csv',
      columns,
      row,
      rowNumber,
      'data_points',
    ),
    derivationId: optionalInteger(
      'food_nutrient.csv',
      rowNumber,
      'derivation_id',
      cell('food_nutrient.csv', columns, row, rowNumber, 'derivation_id'),
    ),
    min: cell('food_nutrient.csv', columns, row, rowNumber, 'min'),
    max: cell('food_nutrient.csv', columns, row, rowNumber, 'max'),
    median: cell('food_nutrient.csv', columns, row, rowNumber, 'median'),
    footnote: cell('food_nutrient.csv', columns, row, rowNumber, 'footnote'),
    minYearAcquired: cell(
      'food_nutrient.csv',
      columns,
      row,
      rowNumber,
      'min_year_acquired',
    ),
  };
}

export function parseUsdaFoodPortionRow(
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
): UsdaFoodPortionRow {
  return {
    usdaId: requireInteger(
      'food_portion.csv',
      rowNumber,
      'id',
      requireCell('food_portion.csv', columns, row, rowNumber, 'id'),
    ),
    fdcId: requireInteger(
      'food_portion.csv',
      rowNumber,
      'fdc_id',
      requireCell('food_portion.csv', columns, row, rowNumber, 'fdc_id'),
    ),
    seqNum: cell('food_portion.csv', columns, row, rowNumber, 'seq_num'),
    amount: cell('food_portion.csv', columns, row, rowNumber, 'amount'),
    measureUnitId: optionalInteger(
      'food_portion.csv',
      rowNumber,
      'measure_unit_id',
      cell('food_portion.csv', columns, row, rowNumber, 'measure_unit_id'),
    ),
    portionDescription: cell(
      'food_portion.csv',
      columns,
      row,
      rowNumber,
      'portion_description',
    ),
    modifier: cell('food_portion.csv', columns, row, rowNumber, 'modifier'),
    gramWeight: cell(
      'food_portion.csv',
      columns,
      row,
      rowNumber,
      'gram_weight',
    ),
    dataPoints: cell(
      'food_portion.csv',
      columns,
      row,
      rowNumber,
      'data_points',
    ),
    footnote: cell('food_portion.csv', columns, row, rowNumber, 'footnote'),
    minYearAcquired: cell(
      'food_portion.csv',
      columns,
      row,
      rowNumber,
      'min_year_acquired',
    ),
  };
}

export function parseUsdaMeasureUnitRow(
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
): UsdaMeasureUnitRow {
  return {
    usdaId: requireInteger(
      'measure_unit.csv',
      rowNumber,
      'id',
      requireCell('measure_unit.csv', columns, row, rowNumber, 'id'),
    ),
    name: requireCell('measure_unit.csv', columns, row, rowNumber, 'name'),
  };
}

export function parseUsdaFoodCategoryRow(
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
): UsdaFoodCategoryRow {
  return {
    usdaId: requireInteger(
      'food_category.csv',
      rowNumber,
      'id',
      requireCell('food_category.csv', columns, row, rowNumber, 'id'),
    ),
    code: cell('food_category.csv', columns, row, rowNumber, 'code'),
    description: requireCell(
      'food_category.csv',
      columns,
      row,
      rowNumber,
      'description',
    ),
  };
}

export function parseUsdaBrandedFoodRow(
  columns: UsdaColumnIndex,
  row: readonly string[],
  rowNumber: number,
): UsdaBrandedFoodRow {
  return {
    fdcId: requireInteger(
      'branded_food.csv',
      rowNumber,
      'fdc_id',
      requireCell('branded_food.csv', columns, row, rowNumber, 'fdc_id'),
    ),
    brandOwner: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'brand_owner',
    ),
    brandName: cell('branded_food.csv', columns, row, rowNumber, 'brand_name'),
    subbrandName: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'subbrand_name',
    ),
    gtinUpc: cell('branded_food.csv', columns, row, rowNumber, 'gtin_upc'),
    ingredients: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'ingredients',
    ),
    notASignificantSourceOf: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'not_a_significant_source_of',
    ),
    servingSize: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'serving_size',
    ),
    servingSizeUnit: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'serving_size_unit',
    ),
    householdServingFulltext: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'household_serving_fulltext',
    ),
    brandedFoodCategory: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'branded_food_category',
    ),
    dataSource: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'data_source',
    ),
    packageWeight: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'package_weight',
    ),
    modifiedDate: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'modified_date',
    ),
    availableDate: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'available_date',
    ),
    marketCountry: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'market_country',
    ),
    discontinuedDate: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'discontinued_date',
    ),
    preparationStateCode: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'preparation_state_code',
    ),
    tradeChannel: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'trade_channel',
    ),
    shortDescription: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'short_description',
    ),
    materialCode: cell(
      'branded_food.csv',
      columns,
      row,
      rowNumber,
      'material_code',
    ),
  };
}
