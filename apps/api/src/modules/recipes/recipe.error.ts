export class RecipeInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeInputError';
  }
}

export class RecipeNotFoundError extends Error {
  constructor() {
    super('Recipe was not found.');
    this.name = 'RecipeNotFoundError';
  }
}
