import { describe, expect, it } from 'vitest';
import {
  DISCREET_NOTIFICATION_BODY,
  DISCREET_NOTIFICATION_TITLE,
} from './notification-types.js';
import {
  buildNotificationPreview,
  previewContainsProtectedText,
} from './notification-preview.js';

const base = {
  authorized: true,
  moduleEnabled: true,
  hidden: false,
  locked: false,
  sensitivity: 'STANDARD' as const,
  visibility: 'HOUSEHOLD' as const,
  ownershipScope: 'HOUSEHOLD' as const,
  preview: 'standard-title' as const,
  moduleName: 'Recipes',
  recordTitle: 'Weeknight stew',
};

describe('buildNotificationPreview', () => {
  it('drops a notification the recipient can no longer open', () => {
    const preview = buildNotificationPreview({ ...base, authorized: false });
    expect(preview.outcome).toBe('drop');
    expect(preview.title).toBe('');
    expect(preview.body).toBe('');
  });

  it('drops a notification for a disabled module', () => {
    const preview = buildNotificationPreview({
      ...base,
      moduleEnabled: false,
    });
    expect(preview.outcome).toBe('drop');
  });

  it('keeps a Standard household title after authorization', () => {
    const preview = buildNotificationPreview(base);
    expect(preview).toEqual({
      outcome: 'full',
      deliveryKind: 'FULL',
      title: 'Recipes',
      body: 'Weeknight stew',
      discreet: false,
    });
  });

  it('omits private and Sensitive content from previews', () => {
    const sensitive = buildNotificationPreview({
      ...base,
      sensitivity: 'SENSITIVE',
      recordTitle: ' saffron broth',
    });
    const privateRecord = buildNotificationPreview({
      ...base,
      visibility: 'PRIVATE',
      recordTitle: 'private cake',
    });
    expect(sensitive).toMatchObject({
      outcome: 'discreet',
      title: DISCREET_NOTIFICATION_TITLE,
      body: DISCREET_NOTIFICATION_BODY,
    });
    expect(privateRecord.discreet).toBe(true);
    expect(
      previewContainsProtectedText(sensitive, ['saffron broth', 'Recipes']),
    ).toBe(false);
    expect(
      previewContainsProtectedText(privateRecord, ['private cake', 'Recipes']),
    ).toBe(false);
  });

  it('never names a Hidden module and stays discreet while Locked', () => {
    const hidden = buildNotificationPreview({
      ...base,
      hidden: true,
      moduleName: 'Sample',
      recordTitle: 'secret note',
    });
    const locked = buildNotificationPreview({
      ...base,
      locked: true,
      recordTitle: 'secret note',
    });
    expect(hidden.title).toBe(DISCREET_NOTIFICATION_TITLE);
    expect(hidden.body).toBe(DISCREET_NOTIFICATION_BODY);
    expect(
      previewContainsProtectedText(hidden, ['Sample', 'secret note']),
    ).toBe(false);
    expect(locked.discreet).toBe(true);
    expect(previewContainsProtectedText(locked, ['secret note'])).toBe(false);
  });
});
