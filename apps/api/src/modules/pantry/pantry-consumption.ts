import type { PantryDrawResponse } from '@vita/types';
import {
  PANTRY_BELOW_ZERO_MESSAGE,
  PantryQuantityError,
  PantryUnitError,
  incompatibleUnitMessage,
} from './pantry.error.js';
import type { PantryConsumeRequest, PantryStockLine } from './pantry.js';
import {
  compareDecimal,
  convertQuantity,
  subtractDecimal,
} from './pantry-quantity.js';

/**
 * Plan a consume without writing.
 * Active rows must all use a unit compatible with the request.
 * Draw order is location sort, location name, location id, earliest expiry
 * (no expiry last), then created time, then item id.
 * A row is taken in full when the request covers its converted quantity,
 * so rounding cannot push the stored quantity below zero.
 */
export function planConsumption(
  lines: readonly PantryStockLine[],
  request: PantryConsumeRequest,
  compare: (
    left: PantryStockLine,
    right: PantryStockLine,
  ) => number = compareStockLines,
): PantryDrawResponse[] {
  const active = [...lines]
    .filter((line) => compareDecimal(line.quantity, '0') > 0)
    .sort(compare);
  if (active.length === 0) {
    throw new PantryQuantityError(PANTRY_BELOW_ZERO_MESSAGE);
  }
  const available = active.map((line) => ({
    line,
    inRequestUnit: availableInRequestUnit(line, request.unit),
  }));
  let remaining = request.quantity;
  const draws: PantryDrawResponse[] = [];
  for (const entry of available) {
    if (compareDecimal(remaining, '0') === 0) {
      break;
    }
    if (compareDecimal(entry.inRequestUnit, '0') === 0) {
      continue;
    }
    const takeAll = compareDecimal(remaining, entry.inRequestUnit) >= 0;
    if (takeAll) {
      draws.push(
        draw(
          entry.line,
          entry.line.quantity,
          entry.inRequestUnit,
          request.unit,
        ),
      );
      remaining = subtractDecimal(remaining, entry.inRequestUnit);
      continue;
    }
    const partial = convertQuantity(remaining, request.unit, entry.line.unit);
    if (compareDecimal(partial, entry.line.quantity) >= 0) {
      draws.push(
        draw(
          entry.line,
          entry.line.quantity,
          entry.inRequestUnit,
          request.unit,
        ),
      );
      remaining = subtractDecimal(remaining, entry.inRequestUnit);
      continue;
    }
    draws.push(draw(entry.line, partial, remaining, request.unit));
    remaining = '0';
  }
  if (compareDecimal(remaining, '0') > 0) {
    throw new PantryQuantityError(PANTRY_BELOW_ZERO_MESSAGE);
  }
  return draws;
}

export function compareStockLines(
  left: PantryStockLine,
  right: PantryStockLine,
): number {
  return (
    left.locationSortOrder - right.locationSortOrder ||
    left.locationName.localeCompare(right.locationName) ||
    left.locationId.localeCompare(right.locationId) ||
    compareExpiry(left.expiresAt, right.expiresAt) ||
    left.createdAt.getTime() - right.createdAt.getTime() ||
    left.itemId.localeCompare(right.itemId)
  );
}

function availableInRequestUnit(
  line: PantryStockLine,
  requestedUnit: string,
): string {
  try {
    return convertQuantity(line.quantity, line.unit, requestedUnit);
  } catch (error: unknown) {
    if (error instanceof PantryUnitError) {
      throw new PantryUnitError(
        incompatibleUnitMessage(requestedUnit, line.unit, line.locationName),
      );
    }
    throw error;
  }
}

function draw(
  line: PantryStockLine,
  quantity: string,
  requestedQuantity: string,
  requestedUnit: string,
): PantryDrawResponse {
  return {
    itemId: line.itemId,
    locationId: line.locationId,
    locationName: line.locationName,
    quantity,
    unit: line.unit,
    requestedQuantity,
    requestedUnit,
  };
}

/**
 * Recipe cooking draws earliest expiry first, then a stable location and
 * item tie-breaker. Manual pantry consume keeps location sort order.
 */
export function compareStockLinesByExpiry(
  left: PantryStockLine,
  right: PantryStockLine,
): number {
  return (
    compareExpiry(left.expiresAt, right.expiresAt) ||
    left.locationSortOrder - right.locationSortOrder ||
    left.locationName.localeCompare(right.locationName) ||
    left.locationId.localeCompare(right.locationId) ||
    left.createdAt.getTime() - right.createdAt.getTime() ||
    left.itemId.localeCompare(right.itemId)
  );
}

function compareExpiry(left: string | null, right: string | null): number {
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}
