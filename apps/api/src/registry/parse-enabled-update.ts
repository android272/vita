import { InvalidModuleUpdateError } from './module-errors.js';

export function parseEnabledUpdate(body: unknown): boolean {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new InvalidModuleUpdateError(
      'Module update body must be a JSON object with an enabled boolean.',
    );
  }

  const record = body as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 1 || keys[0] !== 'enabled') {
    throw new InvalidModuleUpdateError(
      'Module update body must be { "enabled": true } or { "enabled": false }.',
    );
  }
  if (typeof record.enabled !== 'boolean') {
    throw new InvalidModuleUpdateError(
      'Module enabled flag must be a boolean.',
    );
  }
  return record.enabled;
}
