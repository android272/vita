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
