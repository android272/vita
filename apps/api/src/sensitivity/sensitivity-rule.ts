import {
  isRecordSensitivity,
  maxSensitivity,
  sensitivityRank,
  type RecordSensitivity,
} from '@vita/contracts';

export class SensitivityChangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SensitivityChangeError';
  }
}

export interface ModuleSensitivity {
  defaultSensitivity: RecordSensitivity;
  mandatorySensitivity: RecordSensitivity;
}

export function parseRecordSensitivity(value: unknown): RecordSensitivity {
  if (typeof value !== 'string' || !isRecordSensitivity(value)) {
    throw new SensitivityChangeError(
      'sensitivity must be STANDARD or SENSITIVE.',
    );
  }
  return value;
}

/** New records start at the module default, or higher when the writer raises it. */
export function sensitivityForCreate(
  module: ModuleSensitivity,
  requested?: RecordSensitivity,
): RecordSensitivity {
  const floor = maxSensitivity(
    module.defaultSensitivity,
    module.mandatorySensitivity,
  );
  if (requested === undefined) {
    return floor;
  }
  if (
    sensitivityRank(requested) < sensitivityRank(module.mandatorySensitivity)
  ) {
    throw new SensitivityChangeError(
      `sensitivity cannot be lower than ${module.mandatorySensitivity}.`,
    );
  }
  return requested;
}

/**
 * Users may raise Standard to Sensitive.
 * They cannot lower a record below the module mandatory sensitivity.
 */
export function sensitivityForChange(
  module: ModuleSensitivity,
  current: RecordSensitivity,
  next: RecordSensitivity,
): RecordSensitivity {
  if (sensitivityRank(next) < sensitivityRank(module.mandatorySensitivity)) {
    throw new SensitivityChangeError(
      `sensitivity cannot be lower than ${module.mandatorySensitivity}.`,
    );
  }
  if (sensitivityRank(next) < sensitivityRank(current) && next !== current) {
    // Lowering is allowed only down to the mandatory floor.
    return next;
  }
  return next;
}

export function isSensitive(value: RecordSensitivity | undefined): boolean {
  return value === 'SENSITIVE';
}
