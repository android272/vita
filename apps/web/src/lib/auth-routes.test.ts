import { describe, expect, it } from 'vitest';
import { redirectFor, safeNextPath } from './auth-routes';

describe('redirectFor', () => {
  it('sends a fresh instance to setup before login', () => {
    expect(redirectFor('needs-setup', '/')).toBe('/setup');
    expect(redirectFor('needs-setup', '/login')).toBe('/setup');
    expect(redirectFor('needs-setup', '/recipes')).toBe('/setup');
    expect(redirectFor('needs-setup', '/setup')).toBeNull();
  });

  it('sends a signed-out visitor to login and remembers the page', () => {
    expect(redirectFor('anonymous', '/')).toBe('/login');
    expect(redirectFor('anonymous', '/recipes')).toBe('/login?next=%2Frecipes');
    expect(redirectFor('anonymous', '/login')).toBeNull();
  });

  it('keeps members out of admin pages and admins out of setup', () => {
    expect(redirectFor('member', '/users')).toBe('/');
    expect(redirectFor('member', '/settings')).toBe('/settings/units');
    expect(redirectFor('member', '/settings/units')).toBeNull();
    expect(redirectFor('member', '/settings/privacy')).toBeNull();
    expect(redirectFor('admin', '/settings/units')).toBeNull();
    expect(redirectFor('member', '/')).toBeNull();
    expect(redirectFor('member', '/recipes')).toBeNull();
    expect(redirectFor('admin', '/users')).toBeNull();
    expect(redirectFor('admin', '/settings')).toBeNull();
    expect(redirectFor('member', '/settings/nutrition')).toBe('/');
    expect(redirectFor('admin', '/settings/nutrition')).toBeNull();
    expect(redirectFor('member', '/settings/data-sources')).toBeNull();
    expect(redirectFor('admin', '/settings/data-sources')).toBeNull();
    expect(
      redirectFor('member', '/foods/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
    ).toBeNull();
    expect(redirectFor('admin', '/login')).toBe('/');
    expect(redirectFor('member', '/setup')).toBe('/');
  });
});

describe('safeNextPath', () => {
  it('allows an in-app path and rejects an open redirect', () => {
    expect(safeNextPath('/recipes')).toBe('/recipes');
    expect(safeNextPath('/users')).toBe('/users');
    expect(safeNextPath('//evil.example')).toBeNull();
    expect(safeNextPath('https://evil.example')).toBeNull();
    expect(safeNextPath('/login')).toBeNull();
    expect(safeNextPath('/setup')).toBeNull();
    expect(safeNextPath(null)).toBeNull();
  });
});
