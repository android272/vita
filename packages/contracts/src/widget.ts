import type { JsonObject } from './json.js';

/**
 * Widget contract (docs/MODULES.md section 7).
 * Data providers are code bound under `id` by a later registry.
 * Providers must return rows the caller is already allowed to see.
 */
export const WIDGET_SIZES = ['sm', 'md', 'lg'] as const;

export type WidgetSize = (typeof WIDGET_SIZES)[number];

export interface WidgetContract {
  /** `<moduleId>.<name>`. */
  id: string;
  title: string;
  description: string;
  /** Lucide icon name in kebab-case. */
  icon: string;
  sizes: readonly WidgetSize[];
  configSchema: JsonObject;
  defaultConfig: JsonObject;
  /** Positive integer. Old configs that fail validation are discarded. */
  configVersion: number;
  permission: string;
}
