import { hasControlCharacter } from './plain-text.js';

export const HOUSEHOLD_NAME_MAX_LENGTH = 120;

export class InvalidHouseholdNameError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'InvalidHouseholdNameError';
  }
}

/** Trims a household name and rejects an empty or oversized value. */
export function requireHouseholdName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') {
    throw new InvalidHouseholdNameError('Household name is empty.');
  }
  if (trimmed.length > HOUSEHOLD_NAME_MAX_LENGTH) {
    throw new InvalidHouseholdNameError(
      `Household name must be ${HOUSEHOLD_NAME_MAX_LENGTH} characters or fewer.`,
    );
  }
  if (hasControlCharacter(trimmed)) {
    throw new InvalidHouseholdNameError(
      'Household name cannot contain control characters.',
    );
  }
  return trimmed;
}
