export class SettingNotDeclaredError extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`Setting ${key} is not declared.`);
    this.name = 'SettingNotDeclaredError';
    this.key = key;
  }
}

export class InvalidSettingValueError extends Error {
  readonly key: string;

  constructor(key: string, message: string) {
    super(message);
    this.name = 'InvalidSettingValueError';
    this.key = key;
  }
}

export class SettingScopeError extends Error {
  readonly key: string;

  constructor(key: string, message: string) {
    super(message);
    this.name = 'SettingScopeError';
    this.key = key;
  }
}

/** The caller may use the module, but this scope requires an instance admin. */
export class SettingWriteForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettingWriteForbiddenError';
  }
}

export class SettingAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettingAccessError';
  }
}

/**
 * Unit defaults are the shipped instance and module tiers.
 * They are not rows in the four-tier settings tables.
 */
export class UnitDefaultSettingError extends Error {
  readonly key: string;

  constructor(key: string) {
    super(
      `${key} is an instance or module unit default. Use the unit-system settings.`,
    );
    this.name = 'UnitDefaultSettingError';
    this.key = key;
  }
}

/** A stored JSON value does not match the declaration. Do not guess. */
export class InvalidStoredSettingError extends Error {
  readonly key: string;

  constructor(key: string, message: string) {
    super(message);
    this.name = 'InvalidStoredSettingError';
    this.key = key;
  }
}
