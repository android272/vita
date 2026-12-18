export const LOGIN_IDENTIFIER_MAX_LENGTH = 254;
export const LOGIN_PASSWORD_MAX_LENGTH = 1024;

export class InvalidLoginBodyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidLoginBodyError';
  }
}

export interface ParsedLogin {
  identifier: string;
  password: string;
}

/**
 * Reads the login body.
 * Messages name the missing field and never include the submitted password.
 * Unknown fields are ignored so a later factor can add its own field here.
 */
export function parseLoginBody(body: unknown): ParsedLogin {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new InvalidLoginBodyError('Login body must be an object.');
  }
  const record = body as Record<string, unknown>;
  const identifier = record.identifier;
  const password = record.password;
  if (typeof identifier !== 'string' || identifier.trim() === '') {
    throw new InvalidLoginBodyError('Login requires an identifier.');
  }
  if (identifier.trim().length > LOGIN_IDENTIFIER_MAX_LENGTH) {
    throw new InvalidLoginBodyError('Identifier is too long.');
  }
  if (typeof password !== 'string' || password === '') {
    throw new InvalidLoginBodyError('Login requires a password.');
  }
  if (password.length > LOGIN_PASSWORD_MAX_LENGTH) {
    throw new InvalidLoginBodyError('Password is too long.');
  }
  return { identifier: identifier.trim(), password };
}
