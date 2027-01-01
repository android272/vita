import type { NutritionImportReport } from '@vita/types';

/**
 * A nutrition load or translation stopped before writing catalog rows.
 * The message names the file, column, or source id that failed.
 */
export class NutritionIngestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NutritionIngestionError';
  }
}

/**
 * An import failed after a report was saved, or after a FAILED audit row
 * was created for a read or validation error.
 */
export class NutritionImportRunError extends NutritionIngestionError {
  readonly importId: string | null;
  readonly report: NutritionImportReport | null;

  constructor(
    message: string,
    importId: string | null,
    report: NutritionImportReport | null,
  ) {
    super(message);
    this.name = 'NutritionImportRunError';
    this.importId = importId;
    this.report = report;
  }
}
