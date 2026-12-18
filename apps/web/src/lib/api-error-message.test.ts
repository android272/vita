import { ApiClientError } from '@vita/core';
import { describe, expect, it } from 'vitest';
import { apiErrorMessage, loginErrorMessage } from './api-error-message';

describe('apiErrorMessage', () => {
  it('shows the server sentence once', () => {
    const error = new ApiClientError(
      'POST /users/:id/deactivate failed (409): The last active instance admin cannot be deactivated..',
      { status: 409, url: 'http://127.0.0.1:3001/users/1/deactivate' },
    );
    expect(apiErrorMessage(error, 'Could not deactivate that person.')).toBe(
      'The last active instance admin cannot be deactivated.',
    );
  });

  it('says when the server cannot be reached', () => {
    const error = new ApiClientError('Could not reach the Vita API.', {
      status: null,
      url: 'http://127.0.0.1:3001/setup/status',
    });
    expect(apiErrorMessage(error, 'Could not finish setup.')).toMatch(
      /Could not reach the Vita server/,
    );
  });
});

describe('loginErrorMessage', () => {
  it('does not tell a wrong password apart from an unknown account', () => {
    const error = new ApiClientError(
      'POST /auth/login failed (401): Invalid credentials..',
      { status: 401, url: 'http://127.0.0.1:3001/auth/login' },
    );
    expect(loginErrorMessage(error)).toBe(
      'That email, username, or password is not right.',
    );
  });

  it('explains a lockout', () => {
    const error = new ApiClientError(
      'POST /auth/login failed (429): Too many login attempts. Try again later..',
      { status: 429, url: 'http://127.0.0.1:3001/auth/login' },
    );
    expect(loginErrorMessage(error)).toBe(
      'Too many sign-in attempts. Wait a moment and try again.',
    );
  });
});
