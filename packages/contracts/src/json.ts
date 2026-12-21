/**
 * JSON values a manifest may store. Schemas are data. This package does not
 * evaluate them. Runtime validation belongs to the later registries.
 */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { readonly [key: string]: JsonValue };

export type JsonObject = { readonly [key: string]: JsonValue };

export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null) {
    return true;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (Array.isArray(value)) {
    return value.every((entry) => isJsonValue(entry));
  }
  if (typeof value === 'object') {
    return Object.values(value).every((entry) => isJsonValue(entry));
  }
  return false;
}

export function copyJsonValue(value: JsonValue): JsonValue {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => copyJsonValue(entry));
  }
  const copy: { [key: string]: JsonValue } = {};
  for (const key of Object.keys(value)) {
    const entry = value[key];
    if (entry === undefined) {
      throw new Error(`JSON object is missing a value for "${key}".`);
    }
    copy[key] = copyJsonValue(entry);
  }
  return copy;
}

export function copyJsonObject(value: JsonObject): JsonObject {
  const copy = copyJsonValue(value);
  if (typeof copy !== 'object' || copy === null || Array.isArray(copy)) {
    throw new Error('JSON object copy was not an object.');
  }
  return copy;
}
