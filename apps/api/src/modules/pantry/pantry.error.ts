export class PantryInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PantryInputError';
  }
}

export class PantryNotFoundError extends Error {
  constructor() {
    super('Pantry item was not found.');
    this.name = 'PantryNotFoundError';
  }
}

export class PantryLocationNotFoundError extends Error {
  constructor() {
    super('Pantry location was not found.');
    this.name = 'PantryLocationNotFoundError';
  }
}

export class PantryCycleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PantryCycleError';
  }
}

export class PantryLocationOccupiedError extends Error {
  constructor() {
    super(
      'Location still holds items or child locations. Pass moveToLocationId to move them before deleting.',
    );
    this.name = 'PantryLocationOccupiedError';
  }
}

export class PantryQuantityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PantryQuantityError';
  }
}

export class PantryUnitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PantryUnitError';
  }
}

export const PANTRY_BELOW_ZERO_MESSAGE =
  'Not enough stock. That would take the quantity below zero.';

export const PANTRY_SELF_PARENT_MESSAGE =
  'A location cannot be its own parent.';

export const PANTRY_CYCLE_MESSAGE = 'That parent would create a cycle.';

export function incompatibleUnitMessage(
  requestedUnit: string,
  storedUnit: string,
  locationName: string,
): string {
  return `Cannot consume ${requestedUnit} from ${locationName} because that stock is stored in ${storedUnit}, which is not a compatible unit.`;
}
