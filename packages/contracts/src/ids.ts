/** Lowercase kebab-case. `recipes` and `meal-planning` match. `Recipes` does not. */
export const MODULE_ID_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export const MAX_MODULE_ID_LENGTH = 64;

/** `food_log:read` and `camera` both match. */
export const PERMISSION_ID_PATTERN = /^[a-z][a-z0-9_]*(:[a-z][a-z0-9_]*)?$/;

/** Lucide icon names are kebab-case (`book-open`), not PascalCase component names. */
export const LUCIDE_ICON_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const KEBAB = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

const SETTING_NAME = /^[A-Za-z][A-Za-z0-9]*(-[A-Za-z0-9]+)*$/;

const IDEMPOTENCY_KEY = /^[A-Za-z][A-Za-z0-9]*$/;

export function isModuleId(value: string): boolean {
  return value.length <= MAX_MODULE_ID_LENGTH && MODULE_ID_PATTERN.test(value);
}

export function isPermissionId(value: string): boolean {
  return PERMISSION_ID_PATTERN.test(value);
}

export function isLucideIconName(value: string): boolean {
  return (
    value.length <= MAX_MODULE_ID_LENGTH && LUCIDE_ICON_PATTERN.test(value)
  );
}

/** `recipes.add-ingredient`: the manifest id, a dot, and one kebab-case name. */
export function isModuleScopedName(moduleId: string, value: string): boolean {
  const prefix = `${moduleId}.`;
  if (!value.startsWith(prefix)) {
    return false;
  }
  const name = value.slice(prefix.length);
  return (
    name.length > 0 && name.length <= MAX_MODULE_ID_LENGTH && KEBAB.test(name)
  );
}

/**
 * Dotted event name owned by `moduleId`, such as `shopping.item.purchased`.
 * At least one segment follows the module id.
 */
export function isEventNameForModule(moduleId: string, value: string): boolean {
  const prefix = `${moduleId}.`;
  if (!value.startsWith(prefix) || value.length > 128) {
    return false;
  }
  const parts = value.slice(prefix.length).split('.');
  return (
    parts.length > 0 &&
    parts.every(
      (part) =>
        part.length > 0 &&
        part.length <= MAX_MODULE_ID_LENGTH &&
        KEBAB.test(part),
    )
  );
}

/**
 * `<moduleId>.<name>` or `core.<name>`.
 * `shopping.restockPantry` and `core.theme` match.
 */
export function isSettingKey(moduleId: string, value: string): boolean {
  const dot = value.indexOf('.');
  if (dot <= 0 || value.length > 128) {
    return false;
  }
  const owner = value.slice(0, dot);
  const name = value.slice(dot + 1);
  if (owner !== moduleId && owner !== 'core') {
    return false;
  }
  return SETTING_NAME.test(name);
}

export function isIdempotencyKey(value: string): boolean {
  return value.length <= MAX_MODULE_ID_LENGTH && IDEMPOTENCY_KEY.test(value);
}

export function isKebabId(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= MAX_MODULE_ID_LENGTH &&
    KEBAB.test(value)
  );
}
