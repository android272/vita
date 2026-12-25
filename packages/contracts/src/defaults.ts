import {
  CURRENT_PLATFORM_VERSION,
  DEFAULT_MODULE_ICON,
} from './application.js';

/**
 * Values used when a v1 manifest omits a v2 field.
 * Omission uses the default. An empty string or a wrong type is an error.
 * `defaultEnabled` is false so a module that does not opt in stays off.
 * Kitchen manifests set `true` themselves.
 */
export const MODULE_MANIFEST_DEFAULTS = {
  platformVersion: CURRENT_PLATFORM_VERSION,
  icon: DEFAULT_MODULE_ICON,
  defaultEnabled: false,
  defaultSensitivity: 'STANDARD',
  mandatorySensitivity: 'STANDARD',
} as const;
