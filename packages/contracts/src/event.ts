import type { JsonObject } from './json.js';

/**
 * Event contract (docs/MODULES.md section 9).
 * Events carry identifiers. They are not commands and not grants.
 * The API event bus validates `payloadSchema` and delivers to handlers.
 */
export const EVENT_SENSITIVITIES = ['identifiers-only'] as const;

export type EventSensitivity = (typeof EVENT_SENSITIVITIES)[number];

/**
 * Types a flat `payloadSchema` may name.
 * A value is one of these strings, or `{ "type", "nullable": true }`.
 * The API rejects any other shape and any payload field the schema omits.
 */
export const EVENT_PAYLOAD_TYPES = ['string', 'number', 'boolean'] as const;

export type EventPayloadType = (typeof EVENT_PAYLOAD_TYPES)[number];

export function isEventPayloadType(value: string): value is EventPayloadType {
  return (EVENT_PAYLOAD_TYPES as readonly string[]).includes(value);
}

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
