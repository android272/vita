export class FoodLogInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FoodLogInputError';
  }
}

export class FoodLogEntryNotFoundError extends Error {
  constructor() {
    super('Food log entry was not found.');
    this.name = 'FoodLogEntryNotFoundError';
  }
}

/** The entry exists and has no photo to remove. */
export class FoodLogPhotoNotFoundError extends Error {
  constructor() {
    super('Food log photo was not found.');
    this.name = 'FoodLogPhotoNotFoundError';
  }
}

/**
 * The entry points at a FileAsset that is no longer readable.
 * This is a storage mismatch, not a missing entry.
 */
export class FoodLogPhotoMissingError extends Error {
  constructor(entryId: string) {
    super(
      `Food log entry ${entryId} points at a photo that is not in file storage.`,
    );
    this.name = 'FoodLogPhotoMissingError';
  }
}

/** The entry change succeeded, or was not committed, because photo cleanup failed. */
export class FoodLogPhotoCleanupError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'FoodLogPhotoCleanupError';
  }
}

export const FOOD_LOG_NEEDS_CONTENT =
  'A food log entry needs a recipe, a food, or a title.';

export const FOOD_LOG_USER_NOT_MEMBER =
  'That user is not a member of this household.';
