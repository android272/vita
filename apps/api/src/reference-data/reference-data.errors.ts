export class ReferenceDataActorRequiredError extends Error {
  constructor() {
    super('A reference-data actor is required.');
    this.name = 'ReferenceDataActorRequiredError';
  }
}

export class ReferenceDataForbiddenError extends Error {
  constructor(message = 'This reference-data action is not allowed.') {
    super(message);
    this.name = 'ReferenceDataForbiddenError';
  }
}

export class ReferenceDataNotFoundError extends Error {
  readonly id: string;

  constructor(id: string, message = 'Reference data was not found.') {
    super(message);
    this.name = 'ReferenceDataNotFoundError';
    this.id = id;
  }
}

export class ReferenceDataValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReferenceDataValidationError';
  }
}

export class UnregisteredReferenceValueError extends ReferenceDataValidationError {
  constructor(kind: string, value: string, domain: string) {
    super(`${kind} "${value}" is not registered for domain "${domain}".`);
    this.name = 'UnregisteredReferenceValueError';
  }
}

export class ReferenceDataReadOnlyError extends Error {
  constructor() {
    super('Imported reference data is read-only.');
    this.name = 'ReferenceDataReadOnlyError';
  }
}
