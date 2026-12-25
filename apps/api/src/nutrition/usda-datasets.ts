import { NutritionIngestionError } from './nutrition-ingestion.error.js';

export const USDA_DATASET_IDS = ['foundation', 'sr_legacy'] as const;

export type UsdaDatasetId = (typeof USDA_DATASET_IDS)[number];

export interface UsdaOfficialDataset {
  id: UsdaDatasetId;
  label: string;
  datasetVersion: string;
  /** Official FoodData Central CSV zip. Fetched only by an admin-triggered job. */
  downloadUrl: string;
  description: string;
}

/**
 * Official USDA FoodData Central CSV releases the admin UI can import.
 * URLs match the October 2026 Foundation Foods CSV and the April 2018 SR Legacy CSV.
 * The running app never fetches these URLs on a search or a catalog read.
 */
export const USDA_OFFICIAL_DATASETS: readonly UsdaOfficialDataset[] = [
  {
    id: 'foundation',
    label: 'Foundation Foods',
    datasetVersion: 'FoodData Central Foundation Foods October 2026',
    downloadUrl:
      'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-10-29.zip',
    description:
      'USDA Foundation Foods CSV. Generic ingredients with measured nutrients.',
  },
  {
    id: 'sr_legacy',
    label: 'SR Legacy',
    datasetVersion: 'FoodData Central SR Legacy April 2018',
    downloadUrl:
      'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip',
    description:
      'USDA Standard Reference Legacy CSV. The final SR release, still widely used for generic foods.',
  },
];

export function isUsdaDatasetId(value: string): value is UsdaDatasetId {
  return (USDA_DATASET_IDS as readonly string[]).includes(value);
}

export function officialUsdaDataset(id: UsdaDatasetId): UsdaOfficialDataset {
  const found = USDA_OFFICIAL_DATASETS.find((dataset) => dataset.id === id);
  if (found === undefined) {
    throw new NutritionIngestionError(`Unknown USDA dataset "${id}".`);
  }
  return found;
}

export function parseUsdaDatasetIds(value: unknown): UsdaDatasetId[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new NutritionIngestionError(
      'Select Foundation Foods, SR Legacy, or both.',
    );
  }
  const ids: UsdaDatasetId[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !isUsdaDatasetId(entry)) {
      throw new NutritionIngestionError(
        'USDA datasets must be "foundation" or "sr_legacy".',
      );
    }
    if (!ids.includes(entry)) {
      ids.push(entry);
    }
  }
  return ids;
}
