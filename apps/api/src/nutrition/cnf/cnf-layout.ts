import { parseCsv } from '../csv.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';

/**
 * CNF 2026 CSV columns this loader accepts.
 * Headers were taken from the official CNF 2026 download. Health Canada's
 * documentation uses slightly different names in places, such as
 * Scientific_Name. The published files use ScientificName and
 * Measure_Description_and_Unit_EN.
 */

export const CNF_REQUIRED_FILES = [
  'food_name.csv',
  'cnf_food_group.csv',
  'nutrient_name.csv',
  'nutrient_amount.csv',
  'measure_weight_conversion.csv',
  'measure_type.csv',
  'measure_name.csv',
] as const;

export const CNF_PUBLISHED_FILE_NAMES: Readonly<Record<string, string>> = {
  'food_name.csv': 'Food_Name.csv',
  'cnf_food_group.csv': 'CNF_Food_Group.csv',
  'nutrient_name.csv': 'Nutrient_Name.csv',
  'nutrient_amount.csv': 'Nutrient_Amount.csv',
  'measure_weight_conversion.csv': 'Measure_Weight_Conversion.csv',
  'measure_type.csv': 'Measure_Type.csv',
  'measure_name.csv': 'Measure_Name.csv',
};

const FOOD_COLUMNS = {
  required: [
    'Food_Code',
    'Food_Description_EN',
    'Food_Description_FR',
    'Alternate_Description_EN',
    'Alternate_Description_FR',
    'Food_Source_Code',
    'USDA_NDB_Code',
    'CNF_Food_Group_Code',
    'Comment_EN',
    'Comment_FR',
    'ScientificName',
    'Food_Last_Updated_Date',
  ],
  optional: [],
} as const;

const FOOD_GROUP_COLUMNS = {
  required: [
    'CNF_Food_Group_Code',
    'CNF_Food_Group_Description_EN',
    'CNF_Food_Group_Description_FR',
  ],
  optional: [],
} as const;

const NUTRIENT_COLUMNS = {
  required: [
    'Nutrient_Code',
    'Nutrient_Symbol',
    'Nutrient_Unit',
    'Nutrient_Name_EN',
    'Nutrient_Name_FR',
    'Tagname',
    'Nutrient_Decimals',
  ],
  optional: [],
} as const;

const NUTRIENT_AMOUNT_COLUMNS = {
  required: [
    'Food_Code',
    'Nutrient_Code',
    'Nutrient_Amount',
    'STD_Error',
    'Observations',
    'Nutrient_Source_Code',
    'Nutrient_Last_Updated_Date',
  ],
  optional: [],
} as const;

const MEASURE_WEIGHT_COLUMNS = {
  required: [
    'Food_Code',
    'Measure_Type_Code',
    'Measure_Code',
    'Measure_Weight_Conversion',
    'Measure_Weight_Conversion_Last_Updated_Date',
  ],
  optional: [],
} as const;

const MEASURE_TYPE_COLUMNS = {
  required: [
    'Measure_Type_Code',
    'Measure_Type_Description_EN',
    'Measure_Type_Description_FR',
  ],
  optional: [],
} as const;

const MEASURE_NAME_COLUMNS = {
  required: [
    'Measure_Code',
    'Measure_Description_and_Unit_EN',
    'Measure_Description_and_Unit_FR',
  ],
  optional: [],
} as const;

const FILE_COLUMNS: Record<
  string,
  { readonly required: readonly string[]; readonly optional: readonly string[] }
> = {
  'food_name.csv': FOOD_COLUMNS,
  'cnf_food_group.csv': FOOD_GROUP_COLUMNS,
  'nutrient_name.csv': NUTRIENT_COLUMNS,
  'nutrient_amount.csv': NUTRIENT_AMOUNT_COLUMNS,
  'measure_weight_conversion.csv': MEASURE_WEIGHT_COLUMNS,
  'measure_type.csv': MEASURE_TYPE_COLUMNS,
  'measure_name.csv': MEASURE_NAME_COLUMNS,
};

export interface CnfFoodRow {
  foodCode: string;
  foodDescriptionEn: string;
  foodDescriptionFr: string | null;
  alternateDescriptionEn: string | null;
  alternateDescriptionFr: string | null;
  foodSourceCode: string | null;
  usdaNdbCode: string | null;
  cnfFoodGroupCode: string | null;
  commentEn: string | null;
  commentFr: string | null;
  scientificName: string | null;
  foodLastUpdatedDate: string | null;
}

export interface CnfFoodGroupRow {
  foodGroupCode: string;
  descriptionEn: string;
  descriptionFr: string | null;
}

export interface CnfNutrientRow {
  nutrientCode: string;
  nutrientSymbol: string | null;
  nutrientUnit: string;
  nutrientNameEn: string;
  nutrientNameFr: string | null;
  tagname: string | null;
  nutrientDecimals: string | null;
}

export interface CnfNutrientAmountRow {
  foodCode: string;
  nutrientCode: string;
  nutrientAmount: string | null;
  stdError: string | null;
  observations: string | null;
  nutrientSourceCode: string | null;
  nutrientLastUpdatedDate: string | null;
}

export interface CnfMeasureWeightRow {
  foodCode: string;
  measureTypeCode: string;
  measureCode: string;
  measureWeightConversion: string | null;
  measureWeightConversionLastUpdatedDate: string | null;
}

export interface CnfMeasureTypeRow {
  measureTypeCode: string;
  descriptionEn: string;
  descriptionFr: string | null;
}

export interface CnfMeasureNameRow {
  measureCode: string;
  descriptionEn: string;
  descriptionFr: string | null;
}

export interface CnfStagingRows {
  foods: CnfFoodRow[];
  foodGroups: CnfFoodGroupRow[];
  nutrients: CnfNutrientRow[];
  nutrientAmounts: CnfNutrientAmountRow[];
  measureWeights: CnfMeasureWeightRow[];
  measureTypes: CnfMeasureTypeRow[];
  measureNames: CnfMeasureNameRow[];
}

interface ColumnIndex {
  readonly indexByName: ReadonlyMap<string, number>;
}

/**
 * Read CNF CSV text in the source's own columns.
 * Throws before returning when a required file or column is missing, a column
 * is unknown, or a required identity cell is blank or duplicated.
 */
export function parseCnfFiles(
  files: Readonly<Record<string, string>>,
): CnfStagingRows {
  const unknown = Object.keys(files)
    .filter((name) => FILE_COLUMNS[name] === undefined)
    .sort((left, right) => left.localeCompare(right));
  if (unknown.length > 0) {
    throw new NutritionIngestionError(
      `CNF file "${unknown[0]}" is not part of the layout this loader accepts.`,
    );
  }
  for (const name of CNF_REQUIRED_FILES) {
    if (files[name] === undefined) {
      throw new NutritionIngestionError(`CNF file "${name}" is required.`);
    }
  }

  return {
    foods: parseFoods(readFile('food_name.csv', files['food_name.csv'] ?? '')),
    foodGroups: parseFoodGroups(
      readFile('cnf_food_group.csv', files['cnf_food_group.csv'] ?? ''),
    ),
    nutrients: parseNutrients(
      readFile('nutrient_name.csv', files['nutrient_name.csv'] ?? ''),
    ),
    nutrientAmounts: parseNutrientAmounts(
      readFile('nutrient_amount.csv', files['nutrient_amount.csv'] ?? ''),
    ),
    measureWeights: parseMeasureWeights(
      readFile(
        'measure_weight_conversion.csv',
        files['measure_weight_conversion.csv'] ?? '',
      ),
    ),
    measureTypes: parseMeasureTypes(
      readFile('measure_type.csv', files['measure_type.csv'] ?? ''),
    ),
    measureNames: parseMeasureNames(
      readFile('measure_name.csv', files['measure_name.csv'] ?? ''),
    ),
  };
}

function parseFoods(file: ParsedFile): CnfFoodRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const foodCode = requiredCell(
      file,
      row,
      'Food_Code',
      'food_name.csv',
      index,
    );
    if (seen.has(foodCode)) {
      throw new NutritionIngestionError(
        `CNF food_name.csv lists Food_Code "${foodCode}" more than once.`,
      );
    }
    seen.add(foodCode);
    return {
      foodCode,
      foodDescriptionEn: cell(file, row, 'Food_Description_EN'),
      foodDescriptionFr: optionalCell(file, row, 'Food_Description_FR'),
      alternateDescriptionEn: optionalCell(
        file,
        row,
        'Alternate_Description_EN',
      ),
      alternateDescriptionFr: optionalCell(
        file,
        row,
        'Alternate_Description_FR',
      ),
      foodSourceCode: optionalCell(file, row, 'Food_Source_Code'),
      usdaNdbCode: optionalCell(file, row, 'USDA_NDB_Code'),
      cnfFoodGroupCode: optionalCell(file, row, 'CNF_Food_Group_Code'),
      commentEn: optionalCell(file, row, 'Comment_EN'),
      commentFr: optionalCell(file, row, 'Comment_FR'),
      scientificName: optionalCell(file, row, 'ScientificName'),
      foodLastUpdatedDate: optionalCell(file, row, 'Food_Last_Updated_Date'),
    };
  });
}

function parseFoodGroups(file: ParsedFile): CnfFoodGroupRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const foodGroupCode = requiredCell(
      file,
      row,
      'CNF_Food_Group_Code',
      'cnf_food_group.csv',
      index,
    );
    if (seen.has(foodGroupCode)) {
      throw new NutritionIngestionError(
        `CNF cnf_food_group.csv lists CNF_Food_Group_Code "${foodGroupCode}" more than once.`,
      );
    }
    seen.add(foodGroupCode);
    return {
      foodGroupCode,
      descriptionEn: requiredCell(
        file,
        row,
        'CNF_Food_Group_Description_EN',
        'cnf_food_group.csv',
        index,
      ),
      descriptionFr: optionalCell(file, row, 'CNF_Food_Group_Description_FR'),
    };
  });
}

function parseNutrients(file: ParsedFile): CnfNutrientRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const nutrientCode = requiredCell(
      file,
      row,
      'Nutrient_Code',
      'nutrient_name.csv',
      index,
    );
    if (seen.has(nutrientCode)) {
      throw new NutritionIngestionError(
        `CNF nutrient_name.csv lists Nutrient_Code "${nutrientCode}" more than once.`,
      );
    }
    seen.add(nutrientCode);
    return {
      nutrientCode,
      nutrientSymbol: optionalCell(file, row, 'Nutrient_Symbol'),
      nutrientUnit: requiredCell(
        file,
        row,
        'Nutrient_Unit',
        'nutrient_name.csv',
        index,
      ),
      nutrientNameEn: requiredCell(
        file,
        row,
        'Nutrient_Name_EN',
        'nutrient_name.csv',
        index,
      ),
      nutrientNameFr: optionalCell(file, row, 'Nutrient_Name_FR'),
      tagname: optionalCell(file, row, 'Tagname'),
      nutrientDecimals: optionalCell(file, row, 'Nutrient_Decimals'),
    };
  });
}

function parseNutrientAmounts(file: ParsedFile): CnfNutrientAmountRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const foodCode = requiredCell(
      file,
      row,
      'Food_Code',
      'nutrient_amount.csv',
      index,
    );
    const nutrientCode = requiredCell(
      file,
      row,
      'Nutrient_Code',
      'nutrient_amount.csv',
      index,
    );
    const key = `${foodCode}:${nutrientCode}`;
    if (seen.has(key)) {
      throw new NutritionIngestionError(
        `CNF nutrient_amount.csv lists Food_Code "${foodCode}" nutrient "${nutrientCode}" more than once.`,
      );
    }
    seen.add(key);
    return {
      foodCode,
      nutrientCode,
      nutrientAmount: optionalCell(file, row, 'Nutrient_Amount'),
      stdError: optionalCell(file, row, 'STD_Error'),
      observations: optionalCell(file, row, 'Observations'),
      nutrientSourceCode: optionalCell(file, row, 'Nutrient_Source_Code'),
      nutrientLastUpdatedDate: optionalCell(
        file,
        row,
        'Nutrient_Last_Updated_Date',
      ),
    };
  });
}

function parseMeasureWeights(file: ParsedFile): CnfMeasureWeightRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const foodCode = requiredCell(
      file,
      row,
      'Food_Code',
      'measure_weight_conversion.csv',
      index,
    );
    const measureTypeCode = requiredCell(
      file,
      row,
      'Measure_Type_Code',
      'measure_weight_conversion.csv',
      index,
    );
    const measureCode = requiredCell(
      file,
      row,
      'Measure_Code',
      'measure_weight_conversion.csv',
      index,
    );
    const key = `${foodCode}:${measureTypeCode}:${measureCode}`;
    if (seen.has(key)) {
      throw new NutritionIngestionError(
        `CNF measure_weight_conversion.csv lists Food_Code "${foodCode}" measure "${measureCode}" type "${measureTypeCode}" more than once.`,
      );
    }
    seen.add(key);
    return {
      foodCode,
      measureTypeCode,
      measureCode,
      measureWeightConversion: optionalCell(
        file,
        row,
        'Measure_Weight_Conversion',
      ),
      measureWeightConversionLastUpdatedDate: optionalCell(
        file,
        row,
        'Measure_Weight_Conversion_Last_Updated_Date',
      ),
    };
  });
}

function parseMeasureTypes(file: ParsedFile): CnfMeasureTypeRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const measureTypeCode = requiredCell(
      file,
      row,
      'Measure_Type_Code',
      'measure_type.csv',
      index,
    );
    if (seen.has(measureTypeCode)) {
      throw new NutritionIngestionError(
        `CNF measure_type.csv lists Measure_Type_Code "${measureTypeCode}" more than once.`,
      );
    }
    seen.add(measureTypeCode);
    return {
      measureTypeCode,
      descriptionEn: requiredCell(
        file,
        row,
        'Measure_Type_Description_EN',
        'measure_type.csv',
        index,
      ),
      descriptionFr: optionalCell(file, row, 'Measure_Type_Description_FR'),
    };
  });
}

function parseMeasureNames(file: ParsedFile): CnfMeasureNameRow[] {
  const seen = new Set<string>();
  return file.rows.map((row, index) => {
    const measureCode = requiredCell(
      file,
      row,
      'Measure_Code',
      'measure_name.csv',
      index,
    );
    if (seen.has(measureCode)) {
      throw new NutritionIngestionError(
        `CNF measure_name.csv lists Measure_Code "${measureCode}" more than once.`,
      );
    }
    seen.add(measureCode);
    return {
      measureCode,
      descriptionEn: requiredCell(
        file,
        row,
        'Measure_Description_and_Unit_EN',
        'measure_name.csv',
        index,
      ),
      descriptionFr: optionalCell(file, row, 'Measure_Description_and_Unit_FR'),
    };
  });
}

interface ParsedFile {
  readonly columns: ColumnIndex;
  readonly rows: readonly (readonly string[])[];
}

function readFile(fileName: string, text: string): ParsedFile {
  let parsed;
  try {
    parsed = parseCsv(text);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'The CSV could not be parsed.';
    throw new NutritionIngestionError(
      `CNF ${fileName} could not be parsed: ${message}`,
    );
  }
  return {
    columns: columnIndex(fileName, parsed.headers),
    rows: parsed.rows,
  };
}

function columnIndex(
  fileName: string,
  headers: readonly string[],
): ColumnIndex {
  const spec = FILE_COLUMNS[fileName];
  if (spec === undefined) {
    throw new NutritionIngestionError(
      `CNF file "${fileName}" is not part of the layout this loader accepts.`,
    );
  }
  const known = new Set<string>([...spec.required, ...spec.optional]);
  const indexByName = new Map<string, number>();
  for (const header of headers) {
    const name = header.trim();
    if (name === '') {
      throw new NutritionIngestionError(
        `CNF ${fileName} has an empty column name.`,
      );
    }
    if (indexByName.has(name)) {
      throw new NutritionIngestionError(
        `CNF ${fileName} lists column "${name}" more than once.`,
      );
    }
    if (!known.has(name)) {
      throw new NutritionIngestionError(
        `CNF ${fileName} has unknown column "${name}".`,
      );
    }
    indexByName.set(name, indexByName.size);
  }
  for (const name of spec.required) {
    if (!indexByName.has(name)) {
      throw new NutritionIngestionError(
        `CNF ${fileName} is missing required column "${name}".`,
      );
    }
  }
  return { indexByName };
}

function cell(file: ParsedFile, row: readonly string[], name: string): string {
  const index = file.columns.indexByName.get(name);
  if (index === undefined) {
    return '';
  }
  return (row[index] ?? '').trim();
}

function optionalCell(
  file: ParsedFile,
  row: readonly string[],
  name: string,
): string | null {
  const value = cell(file, row, name);
  return value === '' ? null : value;
}

function requiredCell(
  file: ParsedFile,
  row: readonly string[],
  name: string,
  fileName: string,
  index: number,
): string {
  const value = cell(file, row, name);
  if (value === '') {
    throw new NutritionIngestionError(
      `CNF ${fileName} row ${index + 2} is missing ${name}.`,
    );
  }
  return value;
}
