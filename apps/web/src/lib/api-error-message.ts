import { ApiClientError } from '@vita/core';

/**
 * Turns an API client error into a sentence for the page.
 * The client appends a period after the server message, so a message that
 * already ends with one is returned with a single period.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    if (error.status === null) {
      return 'Could not reach the Vita server. Check the connection and try again.';
    }
    const detail = serverDetail(error.message);
    if (detail !== null) {
      return detail;
    }
    if (error.status === 401) {
      return 'Sign in is required.';
    }
    if (error.status === 403) {
      return 'Admin role is required.';
    }
    return fallback;
  }
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return fallback;
}

export function loginErrorMessage(error: unknown): string {
  const message = apiErrorMessage(error, 'Could not sign in.');
  if (message === 'Invalid credentials.') {
    return 'That email, username, or password is not right.';
  }
  if (message === 'Too many login attempts. Try again later.') {
    return 'Too many sign-in attempts. Wait a moment and try again.';
  }
  return message;
}

function serverDetail(message: string): string | null {
  const matched = /failed \(\d+\): (.*)$/u.exec(message);
  const detail = matched?.[1]?.trim() ?? '';
  if (detail === '') {
    return null;
  }
  if (detail.endsWith('..')) {
    return detail.slice(0, -1);
  }
  return detail;
}
