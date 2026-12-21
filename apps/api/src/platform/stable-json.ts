import type { JsonValue } from '@vita/contracts';

/** Stable JSON for comparing contracts. Key order does not matter. */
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
