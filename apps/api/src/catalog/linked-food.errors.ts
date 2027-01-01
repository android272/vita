export class LinkedFoodError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkedFoodError';
  }
}

export class LinkedFoodBusyError extends LinkedFoodError {
  constructor(
    message = 'A nutrition import or linked-food rebuild is already running.',
  ) {
    super(message);
    this.name = 'LinkedFoodBusyError';
  }
}

export class LinkedFoodNotFoundError extends LinkedFoodError {
  readonly id: string;

  constructor(id: string) {
    super('Combined food was not found.');
    this.name = 'LinkedFoodNotFoundError';
    this.id = id;
  }
}

export class LinkedFoodUnavailableError extends LinkedFoodError {
  readonly id: string;

  constructor(id: string) {
    super('Combined food is unavailable.');
    this.name = 'LinkedFoodUnavailableError';
    this.id = id;
  }
}

export class LinkedFoodConflictError extends LinkedFoodError {
  constructor(message: string) {
    super(message);
    this.name = 'LinkedFoodConflictError';
  }
}
