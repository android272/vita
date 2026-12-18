export class SetupAlreadyCompleteError extends Error {
  constructor() {
    super('Setup is already complete.');
    this.name = 'SetupAlreadyCompleteError';
  }
}

export class DefaultHouseholdMissingError extends Error {
  constructor() {
    super(
      'The default household does not exist. Finish setup before adding users.',
    );
    this.name = 'DefaultHouseholdMissingError';
  }
}
