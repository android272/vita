import {
  PlatformInputError,
  PlatformStartupError,
} from '../platform/platform-http.js';

export class SearchRegistrationError extends PlatformStartupError {
  constructor(message: string) {
    super(message);
    this.name = 'SearchRegistrationError';
  }
}

export class SearchQueryError extends PlatformInputError {
  constructor(message: string) {
    super(message);
    this.name = 'SearchQueryError';
  }
}
