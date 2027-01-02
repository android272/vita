import type {
  DataSourceDescriptor,
  ReferenceDomainRegistration,
} from './reference-data.types.js';

/**
 * Built-in sources already seeded by the baseline. Synchronization copies
 * these descriptors into DataSource and never downloads a dataset.
 */
export const BUILTIN_DATA_SOURCE_DESCRIPTORS: readonly DataSourceDescriptor[] =
  [
    {
      code: 'USDA_FDC',
      domain: 'nutrition',
      displayName: 'USDA FoodData Central',
      datasetUrl: 'https://fdc.nal.usda.gov/',
      licenseName: 'Public domain (CC0)',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      attributionText: 'USDA FoodData Central is in the public domain (CC0).',
      redistributionPolicy: 'public_domain',
      notes:
        'Vita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
      defaultPriority: 10,
    },
    {
      code: 'CNF',
      domain: 'nutrition',
      displayName: 'Canadian Nutrient File',
      datasetUrl: 'https://food-nutrition.canada.ca/cnf-fce/',
      licenseName: 'Open Government Licence - Canada',
      licenseUrl: 'https://open.canada.ca/en/open-government-licence-canada',
      attributionText: 'Canadian Nutrient File, Health Canada, 2026',
      redistributionPolicy: 'attribution_required',
      notes:
        'Contains information licensed under the Open Government Licence - Canada.\nVita is not endorsed by Health Canada.\nVita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
      defaultPriority: 20,
    },
    {
      code: 'OPEN_FOOD_FACTS',
      domain: 'nutrition',
      displayName: 'Open Food Facts',
      datasetUrl: 'https://world.openfoodfacts.org/data',
      licenseName: 'Open Database License 1.0',
      licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
      extraLicenseName: 'Database Contents License 1.0',
      extraLicenseUrl: 'https://opendatacommons.org/licenses/dbcl/1-0/',
      attributionText: 'Open Food Facts and its contributors',
      redistributionPolicy: 'share_alike',
      notes:
        'The database is under the Open Database License 1.0. Individual contents are under the Database Contents License 1.0.\nVita does not import Open Food Facts images.\nVita transformed this data into its own format. Recipes, the pantry, and the food log read Vita’s tables.',
      defaultPriority: 30,
    },
    {
      code: 'VITA',
      domain: 'core',
      displayName: 'Vita reference data',
      attributionText: 'Vita reference data',
      redistributionPolicy: 'unknown',
      notes:
        'Vita’s own reference rows, written the same way as imported sources.',
      defaultPriority: 40,
    },
    {
      code: 'USER',
      domain: 'core',
      displayName: 'Household custom items',
      attributionText: 'Household custom items',
      redistributionPolicy: 'no_redistribution',
      notes:
        'Custom household catalog items. These rows are not an imported dataset.',
      defaultPriority: 100,
    },
  ];

/** Core owns the food catalog, so nutrition kinds are registered here. */
export const BUILTIN_REFERENCE_DOMAINS: readonly ReferenceDomainRegistration[] =
  [
    {
      domain: 'nutrition',
      entityKinds: ['food'],
      identifierSchemes: ['fdc_id', 'cnf_food_code', 'gtin'],
      relationshipTypes: [],
      claimTypes: [],
    },
    {
      domain: 'core',
      entityKinds: ['food'],
      identifierSchemes: [],
      relationshipTypes: [],
      claimTypes: [],
    },
  ];
