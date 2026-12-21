import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppDrawer } from './app-drawer.js';
import type { ShellModule } from './module-visibility.js';

const recipes: ShellModule = {
  id: 'recipes',
  name: 'Recipes',
  description: 'Create and edit recipes.',
  icon: 'book-open',
  categories: ['kitchen'],
  aliases: ['cookbook', 'cooking'],
  enabled: true,
  hidden: false,
  locked: false,
  unlocked: false,
};

const shopping: ShellModule = {
  id: 'shopping',
  name: 'Shopping Lists',
  description: 'Groceries for the household.',
  icon: 'shopping-cart',
  categories: ['kitchen', 'errands'],
  aliases: ['groceries'],
  enabled: true,
  hidden: false,
  locked: false,
  unlocked: false,
};

const sample: ShellModule = {
  ...recipes,
  id: 'sample',
  name: 'Sample',
  description: 'Reference module.',
  aliases: [],
  categories: ['reference'],
  enabled: false,
};

describe('AppDrawer', () => {
  it('groups enabled modules, searches aliases, and keeps recent separate from pins', () => {
    const onOpen = vi.fn();
    const onTogglePin = vi.fn();
    render(
      <AppDrawer
        open
        modules={[
          recipes,
          shopping,
          sample,
          {
            ...recipes,
            id: 'food-log',
            name: 'Food log',
            hidden: true,
            categories: ['health'],
          },
        ]}
        recentIds={['recipes']}
        pinnedIds={['shopping']}
        onOpen={onOpen}
        onTogglePin={onTogglePin}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Recent' }).textContent,
    ).toContain('Recipes');
    expect(
      screen.getByRole('region', { name: 'Pinned' }).textContent,
    ).toContain('Shopping Lists');
    expect(screen.getAllByRole('region', { name: 'Kitchen' }).length).toBe(1);
    expect(
      screen.getByRole('region', { name: 'Errands' }).textContent,
    ).toContain('Shopping Lists');
    expect(screen.queryByRole('link', { name: /Sample/ })).toBeNull();
    expect(screen.queryByText('Food log')).toBeNull();

    fireEvent.change(screen.getByLabelText('Search apps'), {
      target: { value: 'groceries' },
    });
    expect(screen.queryByRole('link', { name: /Recipes/ })).toBeNull();
    expect(
      screen.getAllByRole('link', { name: /Shopping Lists/ }).length,
    ).toBeGreaterThan(0);

    const unpin = screen.getAllByRole('button', {
      name: 'Unpin Shopping Lists',
    });
    const unpinButton = unpin[0];
    if (unpinButton === undefined) {
      throw new Error('Expected an unpin button.');
    }
    fireEvent.click(unpinButton);
    expect(onTogglePin).toHaveBeenCalledWith('shopping');
  });

  it('moves focus to the search field and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <AppDrawer
        open
        modules={[recipes]}
        recentIds={[]}
        pinnedIds={[]}
        onOpen={vi.fn()}
        onTogglePin={vi.fn()}
        onClose={onClose}
      />,
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Search apps'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
