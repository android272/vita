import type { HouseholdRole, HouseholdSummary } from '@vita/types';

export interface ActiveHouseholdCandidate {
  householdId: string;
  role: HouseholdRole;
  household: HouseholdSummary;
}

/**
 * Picks the household this session acts in.
 * `memberships` is ordered earliest household first.
 * A stored household id is kept while that membership still exists.
 * Otherwise the earliest remaining membership is used.
 * No membership means there is no active household.
 */
export function resolveActiveHousehold(
  memberships: readonly ActiveHouseholdCandidate[],
  sessionHouseholdId: string | null,
): { household: HouseholdSummary; role: HouseholdRole } | null {
  if (memberships.length === 0) {
    return null;
  }
  if (sessionHouseholdId !== null) {
    const current = memberships.find(
      (membership) => membership.householdId === sessionHouseholdId,
    );
    if (current !== undefined) {
      return { household: current.household, role: current.role };
    }
  }
  const first = memberships[0];
  if (first === undefined) {
    return null;
  }
  return { household: first.household, role: first.role };
}
