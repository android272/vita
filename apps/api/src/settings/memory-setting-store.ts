import type { JsonValue } from '@vita/contracts';
import { UnitDefaultSettingError } from './setting-errors.js';
import { isUnitDefaultKey } from './setting-key.js';
import type {
  SettingAddress,
  SettingStore,
  StoredSettingValue,
} from './setting-store.js';

/** In-memory tiers for unit tests. Not a second unit-default store. */
export class MemorySettingStore implements SettingStore {
  private readonly rows = new Map<string, JsonValue>();

  read(address: SettingAddress): Promise<StoredSettingValue> {
    rejectUnitDefault(address.key);
    const value = this.rows.get(storageKey(address));
    if (value === undefined) {
      return Promise.resolve({ present: false });
    }
    return Promise.resolve({ present: true, value });
  }

  write(address: SettingAddress, value: JsonValue): Promise<void> {
    rejectUnitDefault(address.key);
    this.rows.set(storageKey(address), value);
    return Promise.resolve();
  }

  clear(address: SettingAddress): Promise<void> {
    rejectUnitDefault(address.key);
    this.rows.delete(storageKey(address));
    return Promise.resolve();
  }
}

function storageKey(address: SettingAddress): string {
  switch (address.scope) {
    case 'instance':
      return `instance\u0000${address.key}`;
    case 'module':
      return `module\u0000${requireId(address.moduleId, address.key, 'module')}\u0000${address.key}`;
    case 'household':
      return `household\u0000${requireId(address.householdId, address.key, 'household')}\u0000${address.key}`;
    case 'user':
      return `user\u0000${requireId(address.userId, address.key, 'user')}\u0000${requireId(address.householdId, address.key, 'household')}\u0000${address.key}`;
    default: {
      const unexpected: never = address.scope;
      throw new Error(`Unknown setting scope "${String(unexpected)}".`);
    }
  }
}

function requireId(value: string, key: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new Error(`Setting ${key} requires a ${label} id.`);
  }
  return trimmed;
}

function rejectUnitDefault(key: string): void {
  if (isUnitDefaultKey(key)) {
    throw new UnitDefaultSettingError(key);
  }
}
