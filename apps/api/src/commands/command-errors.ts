import {
  PlatformInputError,
  PlatformNotFoundError,
  PlatformStartupError,
} from '../platform/platform-http.js';

/**
 * Manifest declarations and registered handlers disagree.
 * Thrown during API startup so the process does not serve a partial catalog.
 */
export class CommandRegistrationError extends PlatformStartupError {
  constructor(message: string) {
    super(message);
    this.name = 'CommandRegistrationError';
  }
}

export class CommandNotFoundError extends PlatformNotFoundError {
  constructor(id: string) {
    super(`Command ${id} was not found.`);
    this.name = 'CommandNotFoundError';
  }
}

export class CommandInputError extends PlatformInputError {
  constructor(message: string) {
    super(message);
    this.name = 'CommandInputError';
  }
}
