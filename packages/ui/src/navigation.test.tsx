import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { EllipsisVertical } from 'lucide-react';
import { Menu } from './menu.js';
import { Tabs } from './tabs.js';

describe('Tabs', () => {
  it('moves and selects with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<RecipeTabs />);

    const ingredients = screen.getByRole('tab', { name: 'Ingredients' });
    expect(ingredients.getAttribute('aria-selected')).toBe('true');
    ingredients.focus();
    await user.keyboard('{ArrowRight}');
    expect(
      screen.getByRole('tab', { name: 'Steps' }).getAttribute('aria-selected'),
    ).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toContain('Heat the pan.');
  });

  it('shows an empty list and a panel error', () => {
    const { rerender } = render(<Tabs label="Recipe" tabs={[]} />);
    expect(screen.getByRole('status').textContent).toContain('No sections.');
    expect(screen.queryByRole('tab')).toBeNull();

    rerender(
      <Tabs
        label="Recipe"
        tabs={[
          {
            id: 'ingredients',
            label: 'Ingredients',
            error: 'Ingredients could not load.',
            children: <p>Hidden</p>,
          },
        ]}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'Ingredients could not load.',
    );
    expect(screen.queryByText('Hidden')).toBeNull();
  });
});

describe('Menu', () => {
  it('runs an action from the keyboard and restores focus', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(
      <Menu
        label="Recipe actions"
        items={[
          { id: 'edit', label: 'Edit', onSelect: onEdit },
          { id: 'delete', label: 'Delete', onSelect: onDelete },
        ]}
      />,
    );

    const button = screen.getByRole('button', { name: 'Recipe actions' });
    button.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menu')).toBeTruthy();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('shows an empty menu and closes it with Escape', async () => {
    const user = userEvent.setup();
    render(<Menu label="Recipe actions" items={[]} />);

    await user.click(screen.getByRole('button', { name: 'Recipe actions' }));
    expect(screen.getByRole('status').textContent).toContain('No actions.');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens an icon-only trigger from the keyboard and keeps the popup aligned', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(
      <Menu
        label="Recipe actions"
        icon={EllipsisVertical}
        items={[{ id: 'delete', label: 'Delete recipe', onSelect: onDelete }]}
      />,
    );

    const button = screen.getByRole('button', { name: 'Recipe actions' });
    expect(button.textContent).toBe('');
    expect(button.querySelector('svg')).toBeTruthy();
    button.focus();
    await user.keyboard('{ArrowDown}');
    const menu = screen.getByRole('menu', { name: 'Recipe actions' });
    expect(menu.className).toContain('right-0');
    await user.keyboard('{Enter}');
    expect(onDelete).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('does not open a disabled icon menu', async () => {
    const user = userEvent.setup();
    render(
      <Menu
        label="Recipe actions"
        icon={EllipsisVertical}
        disabled
        items={[{ id: 'delete', label: 'Delete recipe', onSelect: vi.fn() }]}
      />,
    );

    const button = screen.getByRole('button', { name: 'Recipe actions' });
    expect(button).toHaveProperty('disabled', true);
    await user.click(button);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

function RecipeTabs(): ReactElement {
  const [value, setValue] = useState('ingredients');
  return (
    <Tabs
      label="Recipe"
      value={value}
      onChange={setValue}
      tabs={[
        { id: 'ingredients', label: 'Ingredients', children: <p>Oats.</p> },
        { id: 'steps', label: 'Steps', children: <p>Heat the pan.</p> },
      ]}
    />
  );
}
