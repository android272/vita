/**
 * A household id taken from a client body or query.
 * `supplied: false` means the client did not send one.
 * A present value that is not a string cannot match the session.
 */
export type ClientHouseholdClaim =
  { supplied: false } | { supplied: true; householdId: string };

/**
 * Reads `householdId` from a JSON object.
 * Missing, null, and undefined are not claims. The session household is used.
 * Any other present value is a claim and must match the session.
 */
export function readClientHouseholdId(value: unknown): ClientHouseholdClaim {
  if (
    !isRecord(value) ||
    !Object.prototype.hasOwnProperty.call(value, 'householdId')
  ) {
    return { supplied: false };
  }
  const householdId = value.householdId;
  if (householdId === undefined || householdId === null) {
    return { supplied: false };
  }
  if (typeof householdId === 'string') {
    return { supplied: true, householdId };
  }
  return { supplied: true, householdId: '' };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Household ids match when both are absent, or when the trimmed values
 * are equal ignoring case. A client claim uses this against the session.
 */
export function sameHouseholdId(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  return householdKey(left) === householdKey(right);
}

function householdKey(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  return value.trim().toLowerCase();
}
