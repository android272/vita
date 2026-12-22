export class ShoppingInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShoppingInputError';
  }
}

export class ShoppingListNotFoundError extends Error {
  constructor() {
    super('Shopping list was not found.');
    this.name = 'ShoppingListNotFoundError';
  }
}

export class ShoppingItemNotFoundError extends Error {
  constructor() {
    super('Shopping item was not found.');
    this.name = 'ShoppingItemNotFoundError';
  }
}

export const SHOPPING_SELECTED_USERS_HOUSEHOLD_MESSAGE =
  'SELECTED_USERS only accepts members of the same household.';
