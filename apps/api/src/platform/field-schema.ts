import { isJsonValue, type JsonObject, type JsonValue } from '@vita/contracts';

/**
 * Flat field schema used by command `input` and widget `configSchema`.
 * A field is "string", "number", or "boolean", or
 * { "type", "required"?, "nullable"? }.
 * `required` defaults to true. `nullable` defaults to false.
 * An empty object means there are no fields.
 */

const FIELD_TYPES = ['string', 'number', 'boolean'] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export type FieldValue = string | number | boolean | null;

export interface CompiledField {
  type: FieldType;
  required: boolean;
  nullable: boolean;
}

export interface CompiledFieldSchema {
  fields: ReadonlyMap<string, CompiledField>;
}

const FIELD_KEYS = new Set(['type', 'required', 'nullable']);

/** The schema document itself is not a field schema. Startup fails. */
export class FieldSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FieldSchemaError';
  }
}

/**
 * A value does not match a compiled schema.
 * `missing` lists required fields that were absent. Callers that prompt
 * use that list. Extra fields and wrong types throw before a handler runs.
 */
export class FieldValueError extends Error {
  readonly missing: readonly string[];

  constructor(message: string, missing: readonly string[] = []) {
    super(message);
    this.name = 'FieldValueError';
    this.missing = missing;
  }
}

export interface ParsedFieldObject {
  value: { [key: string]: FieldValue };
  missing: string[];
}

export function compileFieldSchema(
  schema: JsonObject,
  label: string,
): CompiledFieldSchema {
  if (!isPlainObject(schema)) {
    throw new FieldSchemaError(`${label} must be a JSON object.`);
  }
  const fields = new Map<string, CompiledField>();
  for (const key of Object.keys(schema)) {
    const raw = schema[key];
    if (raw === undefined) {
      throw new FieldSchemaError(`${label} is missing a value for "${key}".`);
    }
    fields.set(key, readField(label, key, raw));
  }
  return { fields };
}

/**
 * Accept only the fields the schema lists.
 * Extra fields are rejected before missing fields, so a private note cannot
 * ride along on an otherwise valid object.
 */
export function parseFieldObject(
  compiled: CompiledFieldSchema,
  input: unknown,
  label: string,
): ParsedFieldObject {
  if (!isUnknownRecord(input)) {
    throw new FieldValueError(`${label} must be a JSON object.`);
  }

  const extras = Object.keys(input)
    .filter((key) => !compiled.fields.has(key))
    .sort();
  if (extras.length > 0) {
    throw new FieldValueError(
      `${label} includes fields outside the schema: ${extras.join(', ')}.`,
    );
  }

  const missing: string[] = [];
  const value: { [key: string]: FieldValue } = {};
  for (const [key, field] of compiled.fields) {
    if (!Object.hasOwn(input, key)) {
      if (field.required) {
        missing.push(key);
      }
      continue;
    }
    value[key] = readValue(label, key, field, input[key]);
  }
  missing.sort();
  return { value, missing };
}

export function assertComplete(
  parsed: ParsedFieldObject,
  label: string,
): JsonObject {
  if (parsed.missing.length > 0) {
    throw new FieldSchemaError(
      `${label} is missing ${quoteList(parsed.missing)}.`,
    );
  }
  return parsed.value;
}

function readField(
  label: string,
  key: string,
  value: JsonValue,
): CompiledField {
  if (typeof value === 'string') {
    if (!isFieldType(value)) {
      throw fieldError(label, key);
    }
    return { type: value, required: true, nullable: false };
  }
  if (!isPlainObject(value)) {
    throw fieldError(label, key);
  }
  const extras = Object.keys(value).filter((name) => !FIELD_KEYS.has(name));
  if (extras.length > 0) {
    throw new FieldSchemaError(
      `${label} field "${key}" includes fields outside the field contract: ${extras.sort().join(', ')}.`,
    );
  }
  const type = value.type;
  if (typeof type !== 'string' || !isFieldType(type)) {
    throw fieldError(label, key);
  }
  const required = value.required;
  if (required !== undefined && typeof required !== 'boolean') {
    throw fieldError(label, key);
  }
  const nullable = value.nullable;
  if (nullable !== undefined && typeof nullable !== 'boolean') {
    throw fieldError(label, key);
  }
  return {
    type,
    required: required !== false,
    nullable: nullable === true,
  };
}

function readValue(
  label: string,
  key: string,
  field: CompiledField,
  value: unknown,
): FieldValue {
  if (value === null) {
    if (field.nullable) {
      return null;
    }
    throw new FieldValueError(
      `${label} field "${key}" must be ${typePhrase(field)}.`,
    );
  }
  if (field.type === 'string') {
    if (typeof value !== 'string') {
      throw typeError(label, key, field);
    }
    return value;
  }
  if (field.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw typeError(label, key, field);
    }
    return value;
  }
  if (typeof value !== 'boolean') {
    throw typeError(label, key, field);
  }
  return value;
}

function typeError(
  label: string,
  key: string,
  field: CompiledField,
): FieldValueError {
  return new FieldValueError(
    `${label} field "${key}" must be ${typePhrase(field)}.`,
  );
}

function typePhrase(field: CompiledField): string {
  const suffix = field.nullable ? ' or null' : '';
  if (field.type === 'string') {
    return `a string${suffix}`;
  }
  if (field.type === 'number') {
    return `a finite number${suffix}`;
  }
  return `a boolean${suffix}`;
}

function fieldError(label: string, key: string): FieldSchemaError {
  return new FieldSchemaError(
    `${label} field "${key}" must be "string", "number", "boolean", or { "type", "required", "nullable" }.`,
  );
}

function isFieldType(value: string): value is FieldType {
  return (FIELD_TYPES as readonly string[]).includes(value);
}

function isPlainObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUnknownRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function quoteList(values: readonly string[]): string {
  return values.map((value) => `"${value}"`).join(', ');
}

export function isJsonObject(value: unknown): value is JsonObject {
  return isJsonValue(value) && isUnknownRecord(value);
}
