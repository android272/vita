import { describe, expect, it } from 'vitest';
import {
  foodLogRecordOwnership,
  householdRecordOwnership,
} from './kitchen-record-access.js';
import { FOOD_LOG_EXISTING_ACCESS_POLICY } from './food-log-migration.js';

describe('kitchen record ownership', () => {
  it('records household ownership and defaults the privacy controller to the creator', () => {
    expect(
      householdRecordOwnership({
        id: 'recipe-1',
        householdId: 'home',
        createdById: 'cook',
        visibility: 'PRIVATE',
      }),
    ).toEqual({
      scope: 'HOUSEHOLD',
      householdId: 'home',
      visibility: 'PRIVATE',
      privacyControllerUserId: 'cook',
      sensitivity: 'STANDARD',
    });
  });

  it('treats a personal food log entry as owned by the subject user', () => {
    expect(
      foodLogRecordOwnership({
        id: 'entry-1',
        householdId: 'home',
        userId: 'eater',
        ownershipScope: 'PERSONAL',
      }),
    ).toEqual({
      scope: 'PERSONAL',
      ownerUserId: 'eater',
      sensitivity: 'STANDARD',
    });
  });

  it('keeps a preserved household-visible food log entry on the household scope', () => {
    expect(
      foodLogRecordOwnership({
        id: 'entry-1',
        householdId: 'home',
        userId: 'eater',
        ownershipScope: 'HOUSEHOLD',
      }),
    ).toEqual({
      scope: 'HOUSEHOLD',
      householdId: 'home',
      sensitivity: 'STANDARD',
    });
  });

  it('defaults the existing-entry migration policy to Personal', () => {
    expect(FOOD_LOG_EXISTING_ACCESS_POLICY).toBe('PERSONAL');
  });
});
