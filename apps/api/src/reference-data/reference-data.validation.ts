import { ReferenceDataValidationError } from './reference-data.errors.js';
import { emptyToNull, requireToken } from './reference-data.registry.js';

const PAYLOAD_HASH = /^[0-9a-f]{64}$/;

export function requireSourceLocalKey(
  sourceRecordId: string | null,
  sourceLocalKey: string | null | undefined,
): string | null {
  if (sourceRecordId === null) {
    if (sourceLocalKey !== undefined && sourceLocalKey !== null) {
      throw new ReferenceDataValidationError(
        'A custom row cannot carry a source-local key.',
      );
    }
    return null;
  }
  if (sourceLocalKey === undefined || sourceLocalKey === null) {
    throw new ReferenceDataValidationError(
      'An imported row requires a source-local key.',
    );
  }
  return requireToken(sourceLocalKey, 'Source-local key');
}

export function optionalPayloadHash(
  value: string | null | undefined,
): string | null {
  const hash = emptyToNull(value);
  if (hash === null) {
    return null;
  }
  if (!PAYLOAD_HASH.test(hash)) {
    throw new ReferenceDataValidationError(
      'Payload hash must be a lowercase SHA-256 hex digest.',
    );
  }
  return hash;
}

export function parseAmountRange(input: {
  amountMin?: string | null;
  amountMax?: string | null;
  amountUnit?: string | null;
}): {
  amountMin: string | null;
  amountMax: string | null;
  amountUnit: string | null;
} {
  const amountMin = emptyToNull(input.amountMin);
  const amountMax = emptyToNull(input.amountMax);
  const amountUnit = emptyToNull(input.amountUnit);
  if (amountMin === null && amountMax === null) {
    if (amountUnit !== null) {
      throw new ReferenceDataValidationError(
        'An amount unit requires a minimum or maximum amount.',
      );
    }
    return { amountMin: null, amountMax: null, amountUnit: null };
  }
  if (amountUnit === null) {
    throw new ReferenceDataValidationError('An amount range requires a unit.');
  }
  const min = amountMin === null ? null : parseAmount(amountMin, 'Minimum');
  const max = amountMax === null ? null : parseAmount(amountMax, 'Maximum');
  if (min !== null && max !== null && min > max) {
    throw new ReferenceDataValidationError(
      'Amount minimum cannot be greater than amount maximum.',
    );
  }
  return { amountMin, amountMax, amountUnit };
}

export function wouldCreateClassificationCycle(
  termId: string,
  parentTermId: string | null,
  parentOf: (id: string) => string | null,
): boolean {
  if (parentTermId === null) {
    return false;
  }
  if (parentTermId === termId) {
    return true;
  }
  const seen = new Set<string>([termId]);
  let current: string | null = parentTermId;
  while (current !== null) {
    if (seen.has(current)) {
      return true;
    }
    seen.add(current);
    current = parentOf(current);
  }
  return false;
}

function parseAmount(value: string, label: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    throw new ReferenceDataValidationError(`${label} amount is not a number.`);
  }
  return amount;
}
