/**
 * Record-level sensitivity. Field-level sensitivity is a later capability.
 * There is no third tier.
 */
export const RECORD_SENSITIVITIES = ['STANDARD', 'SENSITIVE'] as const;

export type RecordSensitivity = (typeof RECORD_SENSITIVITIES)[number];

export function isRecordSensitivity(value: string): value is RecordSensitivity {
  return (RECORD_SENSITIVITIES as readonly string[]).includes(value);
}

/** Higher rank is more protected. Users may raise, never go below mandatory. */
export function sensitivityRank(value: RecordSensitivity): number {
  return value === 'SENSITIVE' ? 1 : 0;
}

export function maxSensitivity(
  left: RecordSensitivity,
  right: RecordSensitivity,
): RecordSensitivity {
  return sensitivityRank(left) >= sensitivityRank(right) ? left : right;
}
