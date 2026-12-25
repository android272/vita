import { BadRequestException } from '@nestjs/common';
import {
  HOUSEHOLD_RECORD_VISIBILITIES,
  type HouseholdRecordVisibility,
} from '@vita/contracts';

export function parseVisibilityChange(body: unknown): {
  visibility: HouseholdRecordVisibility;
  selectedUserIds: string[];
  clientHouseholdId?: string;
} {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException('body must be an object.');
  }
  const record = body as Record<string, unknown>;
  const visibility = record.visibility;
  if (
    typeof visibility !== 'string' ||
    !(HOUSEHOLD_RECORD_VISIBILITIES as readonly string[]).includes(visibility)
  ) {
    throw new BadRequestException(
      'visibility must be HOUSEHOLD, PRIVATE, or SELECTED_USERS.',
    );
  }
  const selectedUserIds = Array.isArray(record.selectedUserIds)
    ? record.selectedUserIds.filter(
        (value): value is string => typeof value === 'string',
      )
    : [];
  const householdId = record.householdId;
  return {
    visibility: visibility as HouseholdRecordVisibility,
    selectedUserIds,
    ...(typeof householdId === 'string'
      ? { clientHouseholdId: householdId }
      : {}),
  };
}
