import { isUnitSystem, type UnitSystem } from '@vita/units';
import type {
  DimensionOverrideUpdate,
  DimensionUnitUpdate,
} from './dimension-unit-system.js';

export class InvalidUnitSystemBodyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidUnitSystemBodyError';
  }
}

export type InstanceUnitSystemUpdate = DimensionUnitUpdate;

export type ModuleUnitSystemUpdate = DimensionOverrideUpdate;

const INSTANCE_FIELDS = [
  'unitSystem',
  'volumeUnitSystem',
  'weightUnitSystem',
  'lengthUnitSystem',
  'unitDefaults',
] as const;

const DEFAULT_FIELDS = ['volume', 'weight', 'length'] as const;

type DimensionName = (typeof DEFAULT_FIELDS)[number];

type DimensionField =
  'volumeUnitSystem' | 'weightUnitSystem' | 'lengthUnitSystem';

const INSTANCE_SHAPE =
  'Unit system update must set unitSystem, volumeUnitSystem, weightUnitSystem, lengthUnitSystem, or unitDefaults.';

const MODULE_SHAPE =
  'Module unit system update must set unitSystem, volumeUnitSystem, weightUnitSystem, lengthUnitSystem, or unitDefaults. unitSystem may be IMPERIAL, METRIC, or null.';

/**
 * Instance default update. Null is not a system, so it is rejected.
 * `unitSystem` sets volume, weight, and length. A named field, or the same
 * field inside `unitDefaults`, replaces that dimension. The two forms of one
 * dimension must agree when both are present.
 */
export function parseInstanceUnitSystemUpdate(
  body: unknown,
): InstanceUnitSystemUpdate {
  return parseUnitSystemUpdate(body, false, INSTANCE_SHAPE);
}

/**
 * Module override update. `null` clears one dimension, or every dimension
 * when it is `unitSystem`. Any other value must be IMPERIAL or METRIC.
 */
export function parseModuleUnitSystemUpdate(
  body: unknown,
): ModuleUnitSystemUpdate {
  return parseUnitSystemUpdate(body, true, MODULE_SHAPE);
}

function parseUnitSystemUpdate(
  body: unknown,
  allowNull: false,
  shape: string,
): InstanceUnitSystemUpdate;
function parseUnitSystemUpdate(
  body: unknown,
  allowNull: true,
  shape: string,
): ModuleUnitSystemUpdate;
function parseUnitSystemUpdate(
  body: unknown,
  allowNull: boolean,
  shape: string,
): ModuleUnitSystemUpdate {
  const record = requireRecord(body, shape);
  assertKnownFields(record, INSTANCE_FIELDS, shape);
  const fromDefaults = readDefaultsObject(record, allowNull);
  const update: {
    unitSystem?: UnitSystem | null;
    volumeUnitSystem?: UnitSystem | null;
    weightUnitSystem?: UnitSystem | null;
    lengthUnitSystem?: UnitSystem | null;
  } = {};
  if ('unitSystem' in record && record.unitSystem !== undefined) {
    update.unitSystem = readSystem(record.unitSystem, allowNull);
  }
  assignDimension(
    update,
    'volumeUnitSystem',
    'volume',
    record,
    fromDefaults,
    allowNull,
  );
  assignDimension(
    update,
    'weightUnitSystem',
    'weight',
    record,
    fromDefaults,
    allowNull,
  );
  assignDimension(
    update,
    'lengthUnitSystem',
    'length',
    record,
    fromDefaults,
    allowNull,
  );
  if (
    update.unitSystem === undefined &&
    update.volumeUnitSystem === undefined &&
    update.weightUnitSystem === undefined &&
    update.lengthUnitSystem === undefined
  ) {
    throw new InvalidUnitSystemBodyError(shape);
  }
  return update;
}

function assignDimension(
  update: {
    volumeUnitSystem?: UnitSystem | null;
    weightUnitSystem?: UnitSystem | null;
    lengthUnitSystem?: UnitSystem | null;
  },
  field: DimensionField,
  dimension: DimensionName,
  record: Record<string, unknown>,
  fromDefaults: Partial<Record<DimensionName, UnitSystem | null>>,
  allowNull: boolean,
): void {
  const hasDirect = field in record && record[field] !== undefined;
  const direct = hasDirect ? readSystem(record[field], allowNull) : undefined;
  const nested = fromDefaults[dimension];
  if (direct !== undefined && nested !== undefined && direct !== nested) {
    throw new InvalidUnitSystemBodyError(
      `${field} and unitDefaults.${dimension} must be the same unit system.`,
    );
  }
  const value = direct !== undefined ? direct : nested;
  if (value !== undefined) {
    update[field] = value;
  }
}

function readDefaultsObject(
  record: Record<string, unknown>,
  allowNull: boolean,
): Partial<Record<DimensionName, UnitSystem | null>> {
  if (!('unitDefaults' in record) || record.unitDefaults === undefined) {
    return {};
  }
  const value = record.unitDefaults;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidUnitSystemBodyError(
      'unitDefaults must be an object with volume, weight, or length.',
    );
  }
  const defaults = value as Record<string, unknown>;
  assertKnownFields(
    defaults,
    DEFAULT_FIELDS,
    'unitDefaults must be an object with volume, weight, or length.',
  );
  const parsed: Partial<Record<DimensionName, UnitSystem | null>> = {};
  for (const key of DEFAULT_FIELDS) {
    if (!(key in defaults) || defaults[key] === undefined) {
      continue;
    }
    parsed[key] = readSystem(defaults[key], allowNull);
  }
  return parsed;
}

function requireRecord(body: unknown, shape: string): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new InvalidUnitSystemBodyError(shape);
  }
  return body as Record<string, unknown>;
}

function assertKnownFields(
  record: Record<string, unknown>,
  allowed: readonly string[],
  shape: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      throw new InvalidUnitSystemBodyError(`${shape} Unknown field "${key}".`);
    }
  }
}

function readSystem(value: unknown, allowNull: boolean): UnitSystem | null {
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
