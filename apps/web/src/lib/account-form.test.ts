import { describe, expect, it } from 'vitest';
import {
  validateCreateUserForm,
  validateLoginForm,
  validateResetPasswordForm,
  validateSetupForm,
  validateUpdateUserForm,
} from './account-form';

const setupBase = {
  displayName: 'Ada Lovelace',
  email: '',
  username: 'ada',
  householdName: 'Home',
  passwordChoice: 'generate' as const,
  password: '',
  confirmPassword: '',
};

describe('validateSetupForm', () => {
  it('omits a generated password and requires a sign-in name', () => {
    const created = validateSetupForm(setupBase);
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.value.password).toBeUndefined();
      expect(created.value.username).toBe('ada');
      expect(created.value).not.toHaveProperty('role');
    }

    const missing = validateSetupForm({
      ...setupBase,
      email: '  ',
      username: '',
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors.identity).toBe('Enter an email or a username.');
    }
  });

  it('rejects a short password, a mismatch, and a password that matches the name', () => {
    const short = validateSetupForm({
      ...setupBase,
      passwordChoice: 'choose',
      password: 'short',
      confirmPassword: 'short',
    });
    expect(short.ok).toBe(false);
    if (!short.ok) {
      expect(short.errors.password).toMatch(/at least 12/);
    }

    const mismatch = validateSetupForm({
      ...setupBase,
      passwordChoice: 'choose',
      password: 'correct horse battery',
      confirmPassword: 'correct horse batter',
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.errors.confirmPassword).toBe('Passwords do not match.');
    }

    const named = validateSetupForm({
      ...setupBase,
      displayName: 'correct horse',
      passwordChoice: 'choose',
      password: 'correct horse',
      confirmPassword: 'correct horse',
    });
    expect(named.ok).toBe(false);
    if (!named.ok) {
      expect(named.errors.password).toMatch(/must not match/);
    }
  });

  it('rejects an email or username that cannot be stored', () => {
    const email = validateSetupForm({
      ...setupBase,
      email: 'not-an-email',
      username: '',
    });
    expect(email.ok).toBe(false);
    if (!email.ok) {
      expect(email.errors.email).toMatch(/name@example.com/);
    }

    const username = validateSetupForm({
      ...setupBase,
      username: '-ada',
    });
    expect(username.ok).toBe(false);
    if (!username.ok) {
      expect(username.errors.username).toMatch(/letter or digit/);
    }
  });
});

describe('validateCreateUserForm', () => {
  it('keeps the instance role and omits a blank password', () => {
    const created = validateCreateUserForm({
      displayName: 'Grace',
      email: 'Grace@Example.com',
      username: '',
      role: 'MEMBER',
      passwordChoice: 'generate',
      password: '',
      confirmPassword: '',
    });
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.value).toEqual({
        displayName: 'Grace',
        email: 'grace@example.com',
        role: 'MEMBER',
      });
    }
  });

  it('rejects an unknown role', () => {
    const result = validateUpdateUserForm({
      displayName: 'Ada',
      role: 'OWNER',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.role).toBe('Choose Admin or Member.');
    }
  });
});

describe('validateResetPasswordForm', () => {
  it('sends an empty body when the server should generate the password', () => {
    const result = validateResetPasswordForm({
      passwordChoice: 'generate',
      password: 'ignored-because-generate',
      confirmPassword: '',
    });
    expect(result).toEqual({ ok: true, value: {} });
  });
});

describe('validateLoginForm', () => {
  it('requires both fields and keeps the password as typed', () => {
    const missing = validateLoginForm({ identifier: ' ', password: '' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors.identifier).toMatch(/email or username/);
      expect(missing.errors.password).toMatch(/password/);
    }

    const ok = validateLoginForm({
      identifier: ' Ada ',
      password: 'correct horse battery',
    });
    expect(ok).toEqual({
      ok: true,
      value: { identifier: 'Ada', password: 'correct horse battery' },
    });
  });
});
