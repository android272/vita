export class InvalidAccountBodyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAccountBodyError';
  }
}

export function requireObject(
  body: unknown,
  label: string,
): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new InvalidAccountBodyError(`${label} must be an object.`);
  }
  return body as Record<string, unknown>;
}

export function readRequiredText(
  record: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new InvalidAccountBodyError(`${label} is required.`);
  }
  return value;
}

export function readOptionalText(
  record: Record<string, unknown>,
  key: string,
  label: string,
): string | null | undefined {
  if (!(key in record) || record[key] === undefined) {
    return undefined;
  }
  const value = record[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new InvalidAccountBodyError(`${label} must be a string or null.`);
  }
  return value;
}

/**
 * Absent means the server generates a password.
 * An empty string, null, or any other type is rejected so a caller cannot
 * slip in a blank password and have it treated as “generate” or as a default.
 * The password is not trimmed and is not copied into the error.
 */
export function readOptionalPassword(
  record: Record<string, unknown>,
): string | undefined {
  if (!('password' in record) || record.password === undefined) {
    return undefined;
  }
  const value = record.password;
  if (typeof value !== 'string' || value === '') {
    throw new InvalidAccountBodyError(
      'Password must be a non-empty string when it is provided.',
    );
  }
  return value;
}
