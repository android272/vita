import { NutritionIngestionError } from './nutrition-ingestion.error.js';

const DECIMAL = /^(\d{1,10})(?:\.(\d{1,6}))?$/;

/**
 * Canonical decimal text for DECIMAL(16, 6).
 * "2.0" becomes "2". "00.50" becomes "0.5". A value that does not fit is an error.
 */
export function normalizeDecimal(raw: string): string {
  const trimmed = raw.trim();
  const match = DECIMAL.exec(trimmed);
  if (match === null) {
    throw new NutritionIngestionError(
      `Value "${trimmed}" is not a decimal with up to 10 digits and 6 decimal places.`,
    );
  }
  const whole = match[1]!.replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  if (fraction === '') {
    return whole;
  }
  return `${whole}.${fraction}`;
}

export function isPositiveDecimal(value: string): boolean {
  return value !== '0';
}
