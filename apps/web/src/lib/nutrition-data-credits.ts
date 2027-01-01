export interface NutritionDataCredit {
  source: 'USDA_FDC' | 'CNF' | 'OPEN_FOOD_FACTS';
  name: string;
  datasetUrl: string;
  licenseName: string;
  licenseUrl: string;
  extraLicenseName?: string;
  extraLicenseUrl?: string;
  credit: string;
  notes: readonly string[];
}

/**
 * Static credits for licensed nutrition datasets.
 * Opening Data sources and About does not fetch these pages.
 */
export const NUTRITION_DATA_CREDITS: readonly NutritionDataCredit[] = [
  {
    source: 'USDA_FDC',
    name: 'USDA FoodData Central',
    datasetUrl: 'https://fdc.nal.usda.gov/',
    licenseName: 'Public domain (CC0)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    credit: 'USDA FoodData Central is in the public domain (CC0).',
    notes: [
      'Vita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
    ],
  },
  {
    source: 'CNF',
    name: 'Canadian Nutrient File',
    datasetUrl: 'https://food-nutrition.canada.ca/cnf-fce/',
    licenseName: 'Open Government Licence - Canada',
    licenseUrl: 'https://open.canada.ca/en/open-government-licence-canada',
    credit: 'Canadian Nutrient File, Health Canada, 2026',
    notes: [
      'Contains information licensed under the Open Government Licence - Canada.',
      'Vita is not endorsed by Health Canada.',
      'Vita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
    ],
  },
  {
    source: 'OPEN_FOOD_FACTS',
    name: 'Open Food Facts',
    datasetUrl: 'https://world.openfoodfacts.org/data',
    licenseName: 'Open Database License 1.0',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    extraLicenseName: 'Database Contents License 1.0',
    extraLicenseUrl: 'https://opendatacommons.org/licenses/dbcl/1-0/',
    credit: 'Open Food Facts and its contributors',
    notes: [
      'The database is under the Open Database License 1.0. Individual contents are under the Database Contents License 1.0.',
      'Vita does not import Open Food Facts images.',
      'Vita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
    ],
  },
];
