export class AuthorizationChangeError extends Error {
  readonly status: 403 | 404 | 400;

  constructor(message: string, status: 403 | 404 | 400 = 403) {
    super(message);
    this.name = 'AuthorizationChangeError';
    this.status = status;
  }
}

export const PERSONAL_ACCESS_DENIED =
  'Personal data access cannot be granted by this actor.';
export const MANAGEMENT_DENIED =
  'Management access cannot be granted by this actor.';
export const DELEGATION_DENIED =
  'Delegated authority cannot exceed the grantor or be expanded.';
export const PRIVACY_CONTROLLER_DENIED =
  'Only the privacy controller or an authorized delegate can change visibility.';
export const HOUSEHOLD_ADMIN_PRIVACY_DENIED =
  'Household administration cannot override a privacy restriction.';
