import { describe, expect, it } from 'vitest';
import { InvalidAccountBodyError } from './account-body.js';
import {
  parseCreateUserBody,
  parseResetPasswordBody,
  parseUpdateUserBody,
} from './user-body.js';
import { parseSetupBody } from '../setup/setup-body.js';

describe('account request bodies', () => {
  it('reads a setup body and ignores a role field', () => {
    expect(
      parseSetupBody({
        email: ' Ada@Example.com ',
        displayName: ' Ada ',
        householdName: ' Home ',
        role: 'MEMBER',
        password: 'correct-horse-battery',
      }),
    ).toEqual({
      email: ' Ada@Example.com ',
      username: undefined,
      displayName: ' Ada ',
      householdName: ' Home ',
      password: 'correct-horse-battery',
    });
  });

  it('treats a missing setup password as generate and a blank one as invalid', () => {
    expect(
      parseSetupBody({
        username: 'ada',
        displayName: 'Ada',
        householdName: 'Home',
      }).password,
    ).toBeUndefined();

    expect(() =>
      parseSetupBody({
        username: 'ada',
        displayName: 'Ada',
        householdName: 'Home',
        password: '',
      }),
    ).toThrow(InvalidAccountBodyError);
    expect(() =>
      parseSetupBody({
        username: 'ada',
        displayName: 'Ada',
        householdName: 'Home',
        password: null,
      }),
    ).toThrow(/non-empty string/);
  });

  it('requires an instance role when creating a user and keeps household role optional', () => {
    expect(
      parseCreateUserBody({
        username: 'sam',
        displayName: 'Sam',
        role: 'MEMBER',
      }),
    ).toEqual({
      email: undefined,
      username: 'sam',
      displayName: 'Sam',
      role: 'MEMBER',
      householdRole: undefined,
      password: undefined,
    });

    expect(
      parseCreateUserBody({
        email: 'sam@example.com',
        displayName: 'Sam',
        role: 'ADMIN',
        householdRole: 'MEMBER',
        password: 'correct-horse-battery',
      }).householdRole,
    ).toBe('MEMBER');

    expect(() =>
      parseCreateUserBody({
        username: 'sam',
        displayName: 'Sam',
      }),
    ).toThrow(/Instance role/);
    expect(() =>
      parseCreateUserBody({
        username: 'sam',
        displayName: 'Sam',
        role: 'MEMBER',
        householdRole: 'owner',
      }),
    ).toThrow(/Household role/);
  });

  it('requires a display name or a role on update', () => {
    expect(parseUpdateUserBody({ displayName: 'Ada' })).toEqual({
      displayName: 'Ada',
      role: undefined,
    });
    expect(parseUpdateUserBody({ role: 'MEMBER' })).toEqual({
      displayName: undefined,
      role: 'MEMBER',
    });
    expect(() => parseUpdateUserBody({})).toThrow(
      /display name or an instance role/,
    );
    expect(() => parseUpdateUserBody([])).toThrow(InvalidAccountBodyError);
  });

  it('lets a password reset omit the password so one can be generated', () => {
    expect(parseResetPasswordBody({})).toEqual({ password: undefined });
    expect(
      parseResetPasswordBody({ password: 'correct-horse-battery' }),
    ).toEqual({
      password: 'correct-horse-battery',
    });
    expect(() => parseResetPasswordBody({ password: '' })).toThrow(
      /non-empty string/,
    );
  });
});
