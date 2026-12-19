import { isUnitSystem, type UnitSystem } from '@vita/units';

export class InvalidUnitSystemBodyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidUnitSystemBodyError';
  }
}

/**
 * Instance default update. Null is not a system, so it is rejected.
 * The body is only `{ "unitSystem": "IMPERIAL" }` or `"METRIC"`.
 */
export function parseInstanceUnitSystemUpdate(body: unknown): UnitSystem {
  const record = requireUnitSystemBody(
    body,
    'Unit system update must be { "unitSystem": "IMPERIAL" } or { "unitSystem": "METRIC" }.',
  );
  return readUnitSystem(record.unitSystem, false);
}

/**
 * Module override update. `null` clears the override so the module inherits
 * the instance default. Any other value must be IMPERIAL or METRIC.
 */
export function parseModuleUnitSystemUpdate(body: unknown): UnitSystem | null {
  const record = requireUnitSystemBody(
    body,
    'Module unit system update must be { "unitSystem": "IMPERIAL" }, { "unitSystem": "METRIC" }, or { "unitSystem": null }.',
  );
  return readUnitSystem(record.unitSystem, true);
}

function requireUnitSystemBody(
  body: unknown,
  shape: string,
): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new InvalidUnitSystemBodyError(shape);
  }
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 1 || keys[0] !== 'unitSystem') {
    throw new InvalidUnitSystemBodyError(shape);
  }
  return record;
}

function readUnitSystem(value: unknown, allowNull: false): UnitSystem;
function readUnitSystem(value: unknown, allowNull: true): UnitSystem | null;
function readUnitSystem(value: unknown, allowNull: boolean): UnitSystem | null {
  if (allowNull && value === null) {
    return null;
  }
  if (typeof value === 'string' && isUnitSystem(value)) {
    return value;
  }
  throw new InvalidUnitSystemBodyError(
    allowNull
      ? 'Unit system must be IMPERIAL, METRIC, or null.'
      : 'Unit system must be IMPERIAL or METRIC.',
  );
}
