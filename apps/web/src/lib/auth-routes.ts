import { normalizeNavPath } from '@vita/ui';

export const SETUP_PATH = '/setup';
export const LOGIN_PATH = '/login';
export const USERS_PATH = '/users';
export const SETTINGS_PATH = '/settings';
export const UNITS_SETTINGS_PATH = '/settings/units';
export const PRIVACY_SETTINGS_PATH = '/settings/privacy';
export const NUTRITION_SETTINGS_PATH = '/settings/nutrition';
export const DATA_SOURCES_PATH = '/settings/data-sources';

export type GateKind = 'needs-setup' | 'anonymous' | 'member' | 'admin';

/**
 * Instance admin pages. Household role does not grant these.
 * `/settings/units`, `/settings/privacy`, and `/settings/data-sources` are
 * open to every signed-in member. Import controls stay admin-only.
 */
export function isAdminPath(pathname: string): boolean {
  const path = normalizeNavPath(pathname);
  if (
    path === UNITS_SETTINGS_PATH ||
    path.startsWith(`${UNITS_SETTINGS_PATH}/`) ||
    path === PRIVACY_SETTINGS_PATH ||
    path.startsWith(`${PRIVACY_SETTINGS_PATH}/`) ||
    path === DATA_SOURCES_PATH ||
    path.startsWith(`${DATA_SOURCES_PATH}/`)
  ) {
    return false;
  }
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
    if (path === SETTINGS_PATH) {
      return UNITS_SETTINGS_PATH;
    }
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
