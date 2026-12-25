import { describe, expect, it } from 'vitest';
import {
  DISPLAY_NAME_MAX_LENGTH,
  InvalidUserInputError,
  normalizeEmailLookup,
  normalizeLoginIdentifier,
  normalizeNewIdentity,
  normalizeNewUser,
  normalizeUsernameLookup,
  PASSWORD_HASH_MAX_LENGTH,
  requireUserId,
  USERNAME_MAX_LENGTH,
} from './user-input.js';

const hash = 'stored-hash-value';

describe('normalizeNewUser', () => {
  it('requires an email or a username and lowercases both', () => {
    expect(
      normalizeNewUser({
        email: '  Ada@Example.com ',
        username: ' Ada ',
        displayName: '  Ada Lovelace ',
        role: 'ADMIN',
        passwordHash: hash,
      }),
    ).toEqual({
      email: 'ada@example.com',
      username: 'ada',
      displayName: 'Ada Lovelace',
      role: 'ADMIN',
      passwordHash: hash,
    });

    expect(
      normalizeNewUser({
        username: 'member',
        displayName: 'Member',
        role: 'MEMBER',
        passwordHash: hash,
      }).email,
    ).toBeNull();
  });

  it('rejects a user with neither identity', () => {
    expect(() =>
      normalizeNewUser({
        email: '   ',
        username: '',
        displayName: 'Nobody',
        role: 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(InvalidUserInputError);
  });

  it('rejects an invalid email, username, display name, role, or hash', () => {
    expect(() =>
      normalizeNewUser({
        email: 'not-an-email',
        displayName: 'Ada',
        role: 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(/name@example.com/);

    expect(() =>
      normalizeNewUser({
        username: '.ada',
        displayName: 'Ada',
        role: 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(/letter or digit/);

    expect(() =>
      normalizeNewUser({
        username: 'a'.repeat(USERNAME_MAX_LENGTH + 1),
        displayName: 'Ada',
        role: 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(/characters or fewer/);

    expect(() =>
      normalizeNewUser({
        username: 'ada',
        displayName: ' ',
        role: 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(/Display name is empty/);

    expect(() =>
      normalizeNewUser({
        username: 'ada',
        displayName: 'A'.repeat(DISPLAY_NAME_MAX_LENGTH + 1),
        role: 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(/Display name/);

    expect(() =>
      normalizeNewUser({
        username: 'ada',
        displayName: 'Ada\nLovelace',
        role: 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(/control characters/);

    expect(() =>
      normalizeNewUser({
        username: 'ada',
        displayName: 'Ada',
        role: 'member' as 'MEMBER',
        passwordHash: hash,
      }),
    ).toThrow(/ADMIN or MEMBER/);

    expect(() =>
      normalizeNewUser({
        username: 'ada',
        displayName: 'Ada',
        role: 'MEMBER',
        passwordHash: '  hash  ',
      }),
    ).toThrow(/Password hash/);

    expect(() =>
      normalizeNewUser({
        username: 'ada',
        displayName: 'Ada',
        role: 'MEMBER',
        passwordHash: 'h'.repeat(PASSWORD_HASH_MAX_LENGTH + 1),
      }),
    ).toThrow(/Password hash/);
  });

  it('keeps the hash exactly and accepts a unicode display name', () => {
    const passwordHash = 'argon2id$not-a-real-hash';
    const normalized = normalizeNewUser({
      email: 'cafe@example.com',
      displayName: '  Café ',
      role: 'MEMBER',
      passwordHash,
    });

    expect(normalized.passwordHash).toBe(passwordHash);
    expect(normalized.displayName).toBe('Café');
  });
});

describe('normalizeNewIdentity', () => {
  it('allows a display name with no email, username, or password', () => {
    expect(
      normalizeNewIdentity({
        displayName: '  Sam  ',
        role: 'MEMBER',
      }),
    ).toEqual({
      email: null,
      username: null,
      displayName: 'Sam',
      role: 'MEMBER',
    });
  });
});

describe('user lookups', () => {
  it('lowercases lookup keys and rejects blanks and bad ids', () => {
    expect(normalizeEmailLookup('  Ada@Example.com ')).toBe('ada@example.com');
    expect(normalizeUsernameLookup(' Ada ')).toBe('ada');
    expect(() => normalizeEmailLookup('   ')).toThrow(InvalidUserInputError);
    expect(() => normalizeUsernameLookup('')).toThrow(InvalidUserInputError);
    expect(requireUserId(' 00000000-0000-4000-8000-000000000001 ')).toBe(
      '00000000-0000-4000-8000-000000000001',
    );
    expect(() => requireUserId('not-a-uuid')).toThrow(/UUID/);
  });

  it('treats an @ as email and anything else as a username', () => {
    expect(normalizeLoginIdentifier('  Ada@Example.com ')).toEqual({
      kind: 'email',
      value: 'ada@example.com',
    });
    expect(normalizeLoginIdentifier(' Ada ')).toEqual({
      kind: 'username',
      value: 'ada',
    });
    expect(() => normalizeLoginIdentifier('   ')).toThrow(
      InvalidUserInputError,
    );
  });
});
