/**
 * Event-to-notification contract.
 * Modules declare which of their events may become notifications.
 * Core queues identifiers, then re-authorizes at delivery.
 * Preview text is never a grant and is never stored as a delivery payload.
 */
export const NOTIFICATION_PREVIEW_KINDS = [
  'identifiers-only',
  'standard-title',
] as const;

export type NotificationPreviewKind =
  (typeof NOTIFICATION_PREVIEW_KINDS)[number];

export function isNotificationPreviewKind(
  value: string,
): value is NotificationPreviewKind {
  return (NOTIFICATION_PREVIEW_KINDS as readonly string[]).includes(value);
}

export interface NotificationEventDeclaration {
  /** Event name owned by this module, for example `sample.note.saved`. */
  name: string;
  /**
   * `standard-title` may show a Standard household record title after a
   * fresh authorization check. Private, Sensitive, Locked, and Hidden
   * deliveries stay discreet either way.
   */
  preview: NotificationPreviewKind;
}

export interface ModuleNotificationDeclarations {
  events: readonly NotificationEventDeclaration[];
}
