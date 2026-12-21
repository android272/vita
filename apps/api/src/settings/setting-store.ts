import type { JsonValue, SettingScope } from '@vita/contracts';

export interface SettingAddress {
  scope: SettingScope;
  key: string;
  /** Declaring module, or `core` for a core setting. */
  moduleId: string;
  userId: string;
  householdId: string;
}

export type StoredSettingValue =
  | { readonly present: false }
  | { readonly present: true; readonly value: JsonValue };

/**
 * Four storage tiers. Instance values stay in `InstanceSetting`.
 * Unit default keys are not this store.
 */
export interface SettingStore {
  read(address: SettingAddress): Promise<StoredSettingValue>;
  write(address: SettingAddress, value: JsonValue): Promise<void>;
  clear(address: SettingAddress): Promise<void>;
}

export const SETTING_STORE = Symbol('SETTING_STORE');
