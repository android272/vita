import { normalizeNavPath } from '@vita/ui';

export const SETUP_PATH = '/setup';
export const LOGIN_PATH = '/login';
export const USERS_PATH = '/users';
export const SETTINGS_PATH = '/settings';

export type GateKind = 'needs-setup' | 'anonymous' | 'member' | 'admin';

/** Instance admin pages. Household role does not grant these. */
export function isAdminPath(pathname: string): boolean {
  const path = normalizeNavPath(pathname);
  return (
    path === USERS_PATH ||
    path === SETTINGS_PATH ||
    path.startsWith(`${USERS_PATH}/`) ||
    path.startsWith(`${SETTINGS_PATH}/`)
  );
}

/**
 * Where the gate should send this visitor, or null when the current path is allowed.
 * A fresh instance always goes to setup, including when the path is login.
 */
export function redirectFor(kind: GateKind, pathname: string): string | null {
  const path = normalizeNavPath(pathname);
  if (kind === 'needs-setup') {
    return path === SETUP_PATH ? null : SETUP_PATH;
  }
  if (kind === 'anonymous') {
    return path === LOGIN_PATH ? null : loginDestination(path);
  }
  if (path === LOGIN_PATH || path === SETUP_PATH) {
    return '/';
  }
  if (kind === 'member' && isAdminPath(path)) {
    return '/';
  }
  return null;
}

/**
 * A same-origin path to open after sign-in.
 * Rejects protocol-relative URLs and the setup and login pages.
 */
export function safeNextPath(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed === '' || !trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return null;
  }
  if (
    trimmed.includes('\\') ||
    trimmed.includes('://') ||
    trimmed.includes('\0')
  ) {
    return null;
  }
  const path = normalizeNavPath(trimmed);
  if (path === LOGIN_PATH || path === SETUP_PATH) {
    return null;
  }
  return path;
}

function loginDestination(path: string): string {
  if (path === '/' || path === LOGIN_PATH || path === SETUP_PATH) {
    return LOGIN_PATH;
  }
  return `${LOGIN_PATH}?next=${encodeURIComponent(path)}`;
}
