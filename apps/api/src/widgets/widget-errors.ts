import {
  PlatformInputError,
  PlatformNotFoundError,
  PlatformStartupError,
} from '../platform/platform-http.js';

export class WidgetRegistrationError extends PlatformStartupError {
  constructor(message: string) {
    super(message);
    this.name = 'WidgetRegistrationError';
  }
}

export class WidgetNotFoundError extends PlatformNotFoundError {
  constructor(id: string) {
    super(`Widget ${id} was not found.`);
    this.name = 'WidgetNotFoundError';
  }
}

export class WidgetInputError extends PlatformInputError {
  constructor(message: string) {
    super(message);
    this.name = 'WidgetInputError';
  }
}
