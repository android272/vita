import { BadRequestException } from '@nestjs/common';
import { isRecordSensitivity, type RecordSensitivity } from '@vita/contracts';

export function parseSensitivityChange(body: unknown): {
  sensitivity: RecordSensitivity;
  clientHouseholdId?: string;
} {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException('body must be an object.');
  }
  const record = body as Record<string, unknown>;
  const sensitivity = record.sensitivity;
  if (typeof sensitivity !== 'string' || !isRecordSensitivity(sensitivity)) {
    throw new BadRequestException('sensitivity must be STANDARD or SENSITIVE.');
  }
  const householdId = record.householdId;
  return {
    sensitivity,
    ...(typeof householdId === 'string'
      ? { clientHouseholdId: householdId }
      : {}),
  };
}
