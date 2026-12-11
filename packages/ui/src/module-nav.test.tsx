import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  ModuleNav,
  isNavLinkCurrent,
  linksForEnabledModules,
  shellNavLinks,
} from './module-nav.js';

const modules = [
  { id: 'food-log', name: 'Food log', enabled: true },
  { id: 'sample', name: 'Sample', enabled: false },
  { id: 'recipes', name: 'Recipes', enabled: true },
] as const;

describe('linksForEnabledModules', () => {
  it('drops disabled modules and keeps API order', () => {
    expect(linksForEnabledModules(modules)).toEqual([
      { href: '/food-log', label: 'Food log' },
      { href: '/recipes', label: 'Recipes' },
    ]);
  });

  it('returns an empty list when every module is off', () => {
    expect(
      linksForEnabledModules([
        { id: 'sample', name: 'Sample', enabled: false },
      ]),
    ).toEqual([]);
  });
});

describe('shellNavLinks', () => {
  it('starts with Home and then the enabled modules', () => {
    expect(shellNavLinks(modules).map((link) => link.label)).toEqual([
      'Home',
      'Food log',
      'Recipes',
    ]);
  });
});

describe('isNavLinkCurrent', () => {
  it('matches a module path without treating a longer id as the same module', () => {
    expect(isNavLinkCurrent('/recipes', '/recipes')).toBe(true);
    expect(isNavLinkCurrent('/recipes', '/recipes/edit')).toBe(true);
    expect(isNavLinkCurrent('/recipes', '/recipes-extra')).toBe(false);
    expect(isNavLinkCurrent('/', '/')).toBe(true);
    expect(isNavLinkCurrent('/', '/recipes')).toBe(false);
  });
});

describe('ModuleNav', () => {
  const links = shellNavLinks(modules);

  it('omits a disabled module and marks the current page', () => {
    render(
      <ModuleNav
        links={links}
        currentPath="/recipes"
        label="Primary"
        orientation="vertical"
      />,
    );

    expect(screen.queryByRole('link', { name: 'Sample' })).toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Recipes' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it('moves focus with the arrow keys', () => {
    render(
      <ModuleNav
        links={links}
        currentPath="/"
        label="Primary"
        orientation="horizontal"
      />,
    );

    const home = screen.getByRole('link', { name: 'Home' });
    const foodLog = screen.getByRole('link', { name: 'Food log' });
    const recipes = screen.getByRole('link', { name: 'Recipes' });
    home.focus();
    fireEvent.keyDown(home, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(foodLog);
    fireEvent.keyDown(foodLog, { key: 'End' });
    expect(document.activeElement).toBe(recipes);
    fireEvent.keyDown(recipes, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(foodLog);
  });
});
