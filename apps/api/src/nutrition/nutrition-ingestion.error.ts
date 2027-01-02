import type { ReferenceImportReport } from '@vita/types';
import {
  ReferenceImportError,
  ReferenceImportRunError,
} from '../reference-data/pipeline/reference-import.error.js';

/**
 * A nutrition load or translation stopped before writing catalog rows.
 * The message names the file, column, or source id that failed.
 */
export class NutritionIngestionError extends ReferenceImportError {
  constructor(message: string) {
    super(message);
    this.name = 'NutritionIngestionError';
  }
}

/**
 * An import failed after a report was saved, or after a FAILED audit row
 * was created for a read or validation error.
 */
export class NutritionImportRunError extends ReferenceImportRunError {
  constructor(
    message: string,
    importId: string | null,
    report: ReferenceImportReport | null,
  ) {
    super(message, importId, report);
    this.name = 'NutritionImportRunError';
  }
}
