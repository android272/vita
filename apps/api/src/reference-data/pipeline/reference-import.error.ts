import type { ReferenceImportReport } from '@vita/types';

/**
 * A reference-data load or translation stopped before the run finished.
 * The message names the file, column, or source id that failed.
 */
export class ReferenceImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReferenceImportError';
  }
}

/**
 * An import failed after a report was saved, or after a FAILED audit row
 * was created for a read or validation error.
 */
export class ReferenceImportRunError extends ReferenceImportError {
  readonly importId: string | null;
  readonly report: ReferenceImportReport | null;

  constructor(
    message: string,
    importId: string | null,
    report: ReferenceImportReport | null,
  ) {
    super(message);
    this.name = 'ReferenceImportRunError';
    this.importId = importId;
    this.report = report;
  }
}

export class ReferenceImportNotFoundError extends ReferenceImportError {
  constructor(id: string) {
    super(`Reference import ${id} was not found.`);
    this.name = 'ReferenceImportNotFoundError';
  }
}
