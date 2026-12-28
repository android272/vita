export class RecipeInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeInputError';
  }
}

/** A recipe cannot be deleted while another active recipe uses it as a sub-recipe. */
export class RecipeInUseError extends Error {
  constructor() {
    super(
      'This recipe is used as a sub-recipe and cannot be deleted until those links are removed.',
    );
    this.name = 'RecipeInUseError';
  }
}

export class RecipeNotFoundError extends Error {
  constructor() {
    super('Recipe was not found.');
    this.name = 'RecipeNotFoundError';
  }
}

/** The recipe exists and has no photo to remove. */
export class RecipePhotoNotFoundError extends Error {
  constructor() {
    super('Recipe photo was not found.');
    this.name = 'RecipePhotoNotFoundError';
  }
}

/**
 * The recipe points at a FileAsset that is no longer readable.
 * This is a storage mismatch, not a missing recipe.
 */
export class RecipePhotoMissingError extends Error {
  constructor(recipeId: string) {
    super(`Recipe ${recipeId} points at a photo that is not in file storage.`);
    this.name = 'RecipePhotoMissingError';
  }
}

/** The recipe change succeeded, or was not committed, because photo cleanup failed. */
export class RecipePhotoCleanupError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RecipePhotoCleanupError';
  }
}
