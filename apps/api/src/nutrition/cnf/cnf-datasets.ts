import { NutritionIngestionError } from '../nutrition-ingestion.error.js';

export const CNF_DATASET_IDS = ['cnf_2026'] as const;

export type CnfDatasetId = (typeof CNF_DATASET_IDS)[number];

export interface CnfOfficialDataset {
  id: CnfDatasetId;
  label: string;
  datasetVersion: string;
  /** Official CNF 2026 ZIP. Fetched only by an admin-triggered job. */
  downloadUrl: string;
  description: string;
}

/**
 * Official Canadian Nutrient File release the admin UI can import.
 * The published URL redirects to opencanada.blob.core.windows.net.
 * The running app never fetches this URL on a search or a catalog read.
 */
export const CNF_OFFICIAL_DATASETS: readonly CnfOfficialDataset[] = [
  {
    id: 'cnf_2026',
    label: 'Canadian Nutrient File 2026',
    datasetVersion: 'Canadian Nutrient File 2026',
    downloadUrl:
      'https://open.canada.ca/data/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109/resource/019f2a90-e3a9-489d-b6e1-f74f4ba1d006/download/cnf_fcen_all-files-data_2026.zip',
    description:
      'Health Canada Canadian Nutrient File 2026 CSV ZIP. English and French food names with nutrients per 100 g.',
  },
];

export const CNF_DOWNLOAD_START_HOST = 'open.canada.ca';
export const CNF_DOWNLOAD_REDIRECT_HOST = 'opencanada.blob.core.windows.net';

export function isCnfDatasetId(value: string): value is CnfDatasetId {
  return (CNF_DATASET_IDS as readonly string[]).includes(value);
}

export function officialCnfDataset(id: CnfDatasetId): CnfOfficialDataset {
  const found = CNF_OFFICIAL_DATASETS.find((dataset) => dataset.id === id);
  if (found === undefined) {
    throw new NutritionIngestionError(`Unknown CNF dataset "${id}".`);
  }
  return found;
}

export function parseCnfDatasetId(value: unknown): CnfDatasetId {
  if (value === undefined || value === null || value === '') {
    return 'cnf_2026';
  }
  if (typeof value !== 'string' || !isCnfDatasetId(value)) {
    throw new NutritionIngestionError('CNF dataset must be "cnf_2026".');
  }
  return value;
}

/**
 * Accept the official start URL, or an HTTPS redirect to the published blob host.
 * Signed query strings are allowed on the blob host and must not be logged.
 */
export function assertAllowedCnfDownloadUrl(
  value: string,
  kind: 'start' | 'redirect',
): URL {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new NutritionIngestionError(
      'CNF download URL is not an official Canadian Nutrient File dataset.',
    );
  }
  if (parsed.protocol !== 'https:') {
    throw new NutritionIngestionError(
      'CNF download URL is not an official Canadian Nutrient File dataset.',
    );
  }
  if (kind === 'start') {
    const official = officialCnfDataset('cnf_2026');
    if (parsed.href !== official.downloadUrl) {
      throw new NutritionIngestionError(
        'CNF download URL is not an official Canadian Nutrient File dataset.',
      );
    }
    return parsed;
  }
  if (
    parsed.hostname !== CNF_DOWNLOAD_START_HOST &&
    parsed.hostname !== CNF_DOWNLOAD_REDIRECT_HOST
  ) {
    throw new NutritionIngestionError(
      'CNF download redirected to an unexpected host.',
    );
  }
  return parsed;
}
