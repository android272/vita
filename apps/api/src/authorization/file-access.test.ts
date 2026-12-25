import { describe, expect, it } from 'vitest';
import { fileCompleteOutsideScope, fileOutsideScope } from './file-access.js';

const household = 'household-1';
const owner = 'owner-1';
const creator = 'creator-1';
const roommate = 'roommate-1';

const personal = {
  assetId: 'asset-1',
  householdId: household,
  userId: owner,
};

describe('file access scope', () => {
  it('lets only the personal owner read the file', () => {
    expect(fileOutsideScope(personal, owner, household)).toBe(false);
    expect(fileOutsideScope(personal, creator, household)).toBe(true);
    expect(fileOutsideScope(personal, roommate, household)).toBe(true);
  });

  it('lets the creator finish a personal upload owned by someone else', () => {
    expect(
      fileCompleteOutsideScope(personal, creator, household, creator),
    ).toBe(false);
    expect(
      fileCompleteOutsideScope(personal, roommate, household, creator),
    ).toBe(true);
    expect(fileCompleteOutsideScope(personal, owner, household, creator)).toBe(
      false,
    );
  });
});
