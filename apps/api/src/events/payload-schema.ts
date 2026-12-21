import {
  isEventPayloadType,
  type EventContract,
  type EventPayloadType,
  type JsonValue,
} from '@vita/contracts';
import { EventPayloadError, EventSchemaError } from './event-errors.js';
import {
  eventLabel,
  type EventPayload,
  type EventPayloadValue,
} from './event-types.js';

interface CompiledField {
  type: EventPayloadType;
  nullable: boolean;
}

interface CompiledPayloadSchema {
  fields: ReadonlyMap<string, CompiledField>;
}

const FIELD_KEYS = new Set(['type', 'nullable']);

/**
 * Compile a flat payload schema and require the idempotency field to be a
 * required string. Called at startup and again when a payload is checked.
 */
export function compilePayloadSchema(
  contract: EventContract,
): CompiledPayloadSchema {
  const schema = contract.payloadSchema;
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema)) {
    throw new EventSchemaError(
      `Event ${eventLabel(contract.name, contract.version)} payloadSchema must be a JSON object.`,
    );
  }

  const fields = new Map<string, CompiledField>();
  for (const key of Object.keys(schema)) {
    const raw = schema[key];
    if (raw === undefined) {
      throw new EventSchemaError(
        `Event ${eventLabel(contract.name, contract.version)} payloadSchema is missing a value for "${key}".`,
      );
    }
    fields.set(key, readField(contract, key, raw));
  }

  const idempotency = fields.get(contract.idempotency);
  if (
    idempotency === undefined ||
    idempotency.type !== 'string' ||
    idempotency.nullable
  ) {
    throw new EventSchemaError(
      `Event ${eventLabel(contract.name, contract.version)} idempotency field "${contract.idempotency}" must be a required string in payloadSchema.`,
    );
  }

  return { fields };
}

/**
 * Accept only the fields the contract lists.
 * Extra fields are rejected before missing fields and type checks so a
 * private note cannot ride along on an otherwise valid payload.
 */
export function validateEventPayload(
  contract: EventContract,
  value: unknown,
): EventPayload {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new EventPayloadError(
      contract.name,
      contract.version,
      'must be a JSON object.',
    );
  }

  const compiled = compilePayloadSchema(contract);
  const record = value as Record<string, unknown>;
  const extras = Object.keys(record)
    .filter((key) => !compiled.fields.has(key))
    .sort();
  if (extras.length > 0) {
    throw new EventPayloadError(
      contract.name,
      contract.version,
      `includes fields outside the contract: ${extras.join(', ')}.`,
    );
  }

  const missing: string[] = [];
  for (const key of compiled.fields.keys()) {
    if (!Object.hasOwn(record, key)) {
      missing.push(key);
    }
  }
  if (missing.length > 0) {
    throw new EventPayloadError(
      contract.name,
      contract.version,
      `is missing ${quoteList(missing)}.`,
    );
  }

  const payload: { [key: string]: EventPayloadValue } = {};
  for (const [key, field] of compiled.fields) {
    const raw = record[key];
    payload[key] = readValue(contract, key, field, raw);
  }

  return payload;
}

export function readIdempotencyKey(
  contract: EventContract,
  payload: EventPayload,
): string {
  const value = payload[contract.idempotency];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new EventPayloadError(
      contract.name,
      contract.version,
      `idempotency field "${contract.idempotency}" must be a non-empty string.`,
    );
  }
  return value;
}

export function stableJson(value: JsonValue): string {
  return JSON.stringify(sortJson(value));
}

function sortJson(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map((entry) => sortJson(entry));
  }
  if (typeof value === 'object' && value !== null) {
    const sorted: { [key: string]: JsonValue } = {};
    for (const key of Object.keys(value).sort()) {
      const entry = value[key];
      if (entry === undefined) {
        throw new Error(`JSON object is missing a value for "${key}".`);
      }
      sorted[key] = sortJson(entry);
    }
    return sorted;
  }
  return value;
}

function readField(
  contract: EventContract,
  key: string,
  value: JsonValue,
): CompiledField {
  if (typeof value === 'string') {
    if (!isEventPayloadType(value)) {
      throw fieldError(contract, key);
    }
    return { type: value, nullable: false };
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw fieldError(contract, key);
  }

  const extras = Object.keys(value).filter((name) => !FIELD_KEYS.has(name));
  if (extras.length > 0) {
    throw new EventSchemaError(
      `Event ${eventLabel(contract.name, contract.version)} payloadSchema field "${key}" includes fields outside the field contract: ${extras.sort().join(', ')}.`,
    );
  }

  const type = value.type;
  if (typeof type !== 'string' || !isEventPayloadType(type)) {
    throw fieldError(contract, key);
  }

  const nullable = value.nullable;
  if (nullable !== undefined && typeof nullable !== 'boolean') {
    throw fieldError(contract, key);
  }

  return { type, nullable: nullable === true };
}

function readValue(
  contract: EventContract,
  key: string,
  field: CompiledField,
  value: unknown,
): EventPayloadValue {
  if (value === null) {
    if (field.nullable) {
      return null;
    }
    throw new EventPayloadError(
      contract.name,
      contract.version,
      `field "${key}" must be ${typePhrase(field.type)}.`,
    );
  }

  if (field.type === 'string') {
    if (typeof value !== 'string') {
      throw typeError(contract, key, field);
    }
    return value;
  }
  if (field.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw typeError(contract, key, field);
    }
    return value;
  }
  if (typeof value !== 'boolean') {
    throw typeError(contract, key, field);
  }
  return value;
}

function typeError(
  contract: EventContract,
  key: string,
  field: CompiledField,
): EventPayloadError {
  const suffix = field.nullable ? ' or null' : '';
  return new EventPayloadError(
    contract.name,
    contract.version,
    `field "${key}" must be ${typePhrase(field.type)}${suffix}.`,
  );
}

function typePhrase(type: EventPayloadType): string {
  if (type === 'string') {
    return 'a string';
  }
  if (type === 'number') {
    return 'a finite number';
  }
  return 'a boolean';
}

function fieldError(contract: EventContract, key: string): EventSchemaError {
  return new EventSchemaError(
    `Event ${eventLabel(contract.name, contract.version)} payloadSchema field "${key}" must be "string", "number", "boolean", or { "type", "nullable" }.`,
  );
}

function quoteList(values: readonly string[]): string {
  return values.map((value) => `"${value}"`).join(', ');
}
