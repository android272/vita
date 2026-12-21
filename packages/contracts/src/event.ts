import type { JsonObject } from './json.js';

/**
 * Event contract (docs/MODULES.md section 9).
 * Events carry identifiers. They are not commands and not grants.
 * Delivery, retries, and subscribers are a later wave.
 */
export const EVENT_SENSITIVITIES = ['identifiers-only'] as const;

export type EventSensitivity = (typeof EVENT_SENSITIVITIES)[number];

export interface EventContract {
  /** Dotted name owned by `moduleId`, for example `shopping.item.purchased`. */
  name: string;
  /** Positive integer. Independent of the module's semver. */
  version: number;
  /** Producer module id. */
  moduleId: string;
  /** Schema for the payload. Not a sample record. */
  payloadSchema: JsonObject;
  sensitivity: EventSensitivity;
  /** Field subscribers can store to drop a duplicate delivery, such as `eventId`. */
  idempotency: string;
}

export interface ModuleEventDeclarations {
  publishes: readonly EventContract[];
  subscribes: readonly EventContract[];
}
