import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button.js';
import { Card } from './card.js';
import { List } from './list.js';
import { PageHeader } from './page-header.js';
import { RestrictedState } from './restricted-state.js';
import { SectionHeader } from './section-header.js';
import { WidgetFrame } from './widget-frame.js';

describe('PageHeader', () => {
  it('reaches the action from the keyboard and shows empty and error copy', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(
      <PageHeader
        title="Recipes"
        emptyMessage="No recipes yet."
        error="Could not load recipes."
        actions={
          <Button type="button" onClick={onAdd}>
            Add recipe
          </Button>
        }
      />,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Recipes' }),
    ).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('No recipes yet.');
    expect(screen.getByRole('alert').textContent).toContain(
      'Could not load recipes.',
    );
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onAdd).toHaveBeenCalledOnce();
  });
});

describe('SectionHeader', () => {
  it('uses a section heading and shows an error', () => {
    render(
      <SectionHeader
        title="This week"
        level={2}
        emptyMessage="No meals planned."
        error="Could not load the plan."
      />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'This week' }),
    ).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'No meals planned.',
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'Could not load the plan.',
    );
  });
});

describe('Card', () => {
  it('shows an empty card and retries an error from the keyboard', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(
      <Card title="Pantry" emptyMessage="Add the first item." />,
    );
    expect(screen.getByRole('region', { name: 'Pantry' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'Add the first item.',
    );

    rerender(
      <Card
        title="Pantry"
        error="Could not load the pantry."
        onRetry={onRetry}
      />,
    );
    const retry = screen.getByRole('button', { name: 'Try again' });
    retry.focus();
    await user.keyboard('{Enter}');
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert').textContent).toContain(
      'Could not load the pantry.',
    );
  });
});

describe('List', () => {
  it('moves the selection from the keyboard and says which row is selected', async () => {
    const user = userEvent.setup();
    render(<RecipeList />);

    await user.tab();
    await user.keyboard('{ArrowDown}');
    const rice = screen.getByRole('option', { name: /Rice/ });
    expect(rice.getAttribute('aria-selected')).toBe('true');
    expect(rice.textContent).toContain('Selected');
    expect(
      screen
        .getByRole('option', { name: 'Oats' })
        .getAttribute('aria-selected'),
    ).toBe('false');
  });

  it('shows an empty list and retries an error from the keyboard', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(<List label="Recipes" items={[]} />);
    expect(screen.getByRole('status').textContent).toContain(
      'There is nothing to show yet.',
    );
    expect(screen.queryByRole('option')).toBeNull();

    rerender(
      <List
        label="Recipes"
        items={[{ id: 'oats', label: 'Oats' }]}
        error="Could not load recipes."
        onRetry={onRetry}
      />,
    );
    expect(screen.queryByRole('option')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Try again' });
    retry.focus();
    await user.keyboard('{Enter}');
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe('RestrictedState', () => {
  it('is in reading order and does not name a hidden record', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Before</button>
        <RestrictedState
          title="Restricted"
          message="You cannot see these items."
        />
        <button type="button">After</button>
      </>,
    );

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('You cannot see these items.');
    expect(status.textContent).not.toContain('oats');
    expect(status.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(status.querySelector('button')).toBeNull();
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Before' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'After' }),
    );
  });
});

describe('WidgetFrame', () => {
  it('shows empty, restricted, and a keyboard retry without fetching', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(
      <WidgetFrame
        title="Low stock"
        status={{
          kind: 'empty',
          title: 'No low items',
          message: 'The pantry is stocked.',
        }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Low stock' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'The pantry is stocked.',
    );

    rerender(
      <WidgetFrame
        title="Low stock"
        status={{
          kind: 'restricted',
          title: 'Restricted',
          message: 'You cannot see these items.',
        }}
      />,
    );
    expect(screen.getByRole('status').textContent).not.toContain('secret note');

    rerender(
      <WidgetFrame
        title="Low stock"
        status={{
          kind: 'error',
          title: 'Could not load',
          message: 'Try the widget again.',
          onRetry,
        }}
      />,
    );
    const retry = screen.getByRole('button', { name: 'Try again' });
    retry.focus();
    await user.keyboard('{Enter}');
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

function RecipeList(): ReactElement {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <List
      label="Recipes"
      items={[
        { id: 'oats', label: 'Oats' },
        { id: 'rice', label: 'Rice' },
      ]}
      selectedId={selectedId}
      onSelect={setSelectedId}
    />
  );
}
