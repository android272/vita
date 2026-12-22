export class MealPlanInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MealPlanInputError';
  }
}

export class MealSlotNotFoundError extends Error {
  constructor() {
    super('Meal slot was not found.');
    this.name = 'MealSlotNotFoundError';
  }
}

export class MealPlanEntryNotFoundError extends Error {
  constructor() {
    super('Meal plan entry was not found.');
    this.name = 'MealPlanEntryNotFoundError';
  }
}

export class MealSlotInUseError extends Error {
  constructor() {
    super('Move or delete the meals in this slot before deleting it.');
    this.name = 'MealSlotInUseError';
  }
}

export const MEAL_NEEDS_CONTENT = 'A meal needs a recipe or a title.';

export const COPY_SAME_WEEK = 'Copy the week onto a different week.';

export const SLOT_NAME_TAKEN = 'A meal slot with that name already exists.';
