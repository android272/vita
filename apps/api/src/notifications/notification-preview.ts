import type {
  NotificationPreview,
  NotificationPreviewInput,
} from './notification-types.js';
import {
  DISCREET_NOTIFICATION_BODY,
  DISCREET_NOTIFICATION_TITLE,
} from './notification-types.js';

/**
 * Build the preview that may leave the server.
 * Unauthorized or disabled modules drop. Private, Sensitive, Locked, and
 * Hidden deliveries stay discreet. Hidden modules are never named.
 */
export function buildNotificationPreview(
  input: NotificationPreviewInput,
): NotificationPreview {
  if (!input.authorized || !input.moduleEnabled) {
    return dropped();
  }
  if (mustDiscreet(input)) {
    return discreet();
  }
  const title =
    input.moduleName.trim() === ''
      ? DISCREET_NOTIFICATION_TITLE
      : input.moduleName;
  const body =
    input.preview === 'standard-title' &&
    input.recordTitle !== null &&
    input.recordTitle.trim() !== ''
      ? input.recordTitle
      : DISCREET_NOTIFICATION_BODY;
  return {
    outcome: 'full',
    deliveryKind: 'FULL',
    title,
    body,
    discreet: false,
  };
}

export function previewContainsProtectedText(
  preview: NotificationPreview,
  protectedTexts: readonly string[],
): boolean {
  const haystack = `${preview.title}\n${preview.body}`.toLowerCase();
  return protectedTexts.some((text) => {
    const needle = text.trim().toLowerCase();
    return needle !== '' && haystack.includes(needle);
  });
}

function mustDiscreet(input: NotificationPreviewInput): boolean {
  if (input.hidden || input.locked) {
    return true;
  }
  if (input.sensitivity === 'SENSITIVE') {
    return true;
  }
  if (input.ownershipScope === 'PERSONAL') {
    return true;
  }
  if (input.visibility !== null && input.visibility !== 'HOUSEHOLD') {
    return true;
  }
  return false;
}

function discreet(): NotificationPreview {
  return {
    outcome: 'discreet',
    deliveryKind: 'DISCREET',
    title: DISCREET_NOTIFICATION_TITLE,
    body: DISCREET_NOTIFICATION_BODY,
    discreet: true,
  };
}

function dropped(): NotificationPreview {
  return {
    outcome: 'drop',
    deliveryKind: null,
    title: '',
    body: '',
    discreet: true,
  };
}
