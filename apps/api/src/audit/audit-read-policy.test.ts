import { describe, expect, it } from 'vitest';
import { decideReadAudit } from './audit-read-policy.js';
import { userActor } from './audit-types.js';
import { sanitizeAuditMetadata, AuditPayloadError } from './audit-payload.js';
import { shouldSkipRepeatedView, windowQuery } from './audit-aggregation.js';

describe('audit read policy', () => {
  it('excludes ordinary Standard household reads', () => {
    expect(
      decideReadAudit({
        actor: userActor('actor'),
        resourceType: 'recipe',
        resourceId: 'recipe-1',
        moduleId: 'recipes',
        householdId: 'home',
        readKind: 'standard-household',
      }),
    ).toEqual({ record: false });
  });

  it('records Sensitive reads individually', () => {
    expect(
      decideReadAudit({
        actor: userActor('actor'),
        resourceType: 'care-note',
        resourceId: 'note-1',
        moduleId: 'care',
        sensitivity: 'SENSITIVE',
        readKind: 'sensitive',
      }),
    ).toEqual({ record: true, action: 'SENSITIVE_READ' });
  });

  it('records cross-user personal and private reads', () => {
    expect(
      decideReadAudit({
        actor: userActor('viewer'),
        resourceType: 'food-log-entry',
        resourceId: 'entry-1',
        moduleId: 'food-log',
        ownerUserId: 'owner',
        readKind: 'personal',
      }),
    ).toEqual({ record: true, action: 'PERSONAL_READ' });
    expect(
      decideReadAudit({
        actor: userActor('viewer'),
        resourceType: 'shopping-item',
        resourceId: 'item-1',
        moduleId: 'shopping',
        ownerUserId: 'owner',
        readKind: 'private',
        privateRecord: true,
      }),
    ).toEqual({ record: true, action: 'PRIVATE_READ' });
  });

  it('does not record a person reading their own personal record', () => {
    expect(
      decideReadAudit({
        actor: userActor('owner'),
        resourceType: 'food-log-entry',
        resourceId: 'entry-1',
        moduleId: 'food-log',
        ownerUserId: 'owner',
        readKind: 'personal',
      }),
    ).toEqual({ record: false });
  });
});

describe('audit payload', () => {
  it('rejects sensitive record content in metadata', () => {
    expect(() => sanitizeAuditMetadata({ note: 'secret' })).toThrow(
      AuditPayloadError,
    );
    expect(() => sanitizeAuditMetadata({ password: 'x' })).toThrow(
      AuditPayloadError,
    );
    expect(sanitizeAuditMetadata({ adminAction: 'password_reset' })).toEqual({
      adminAction: 'password_reset',
    });
  });
});

describe('audit aggregation', () => {
  it('skips a repeated view inside the window', () => {
    expect(shouldSkipRepeatedView(0)).toBe(false);
    expect(shouldSkipRepeatedView(1)).toBe(true);
    const query = windowQuery({
      actorUserId: 'actor',
      action: 'SENSITIVE_READ',
      resourceType: 'care-note',
      resourceId: 'note-1',
      now: new Date('2026-12-25T12:00:00.000Z'),
      windowMs: 60_000,
    });
    expect(query.since.toISOString()).toBe('2026-12-25T11:59:00.000Z');
  });
});
