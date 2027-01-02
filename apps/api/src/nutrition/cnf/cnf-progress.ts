import {
  acquirePhaseProgress,
  downloadProgressPercent,
  userFacingUsdaError,
} from '../usda-progress.js';
import { userFacingReferenceImportError } from '../../reference-data/pipeline/reference-import-progress.js';

export { acquirePhaseProgress, downloadProgressPercent };

export function userFacingCnfError(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (/Food_Name\.csv was found/i.test(trimmed)) {
    return 'The zip does not contain a Canadian Nutrient File CSV dataset.';
  }
  if (/incomplete archive/i.test(trimmed)) {
    return 'Health Canada served an incomplete archive. Retry the download, or upload the official CNF zip instead.';
  }
  if (/unexpected host/i.test(trimmed)) {
    return 'CNF download redirected to an unexpected host.';
  }
  const usda = userFacingUsdaError(value);
  if (usda !== null && usda !== value && !/USDA/i.test(usda)) {
    return usda;
  }
  return userFacingReferenceImportError('CNF', value);
}
