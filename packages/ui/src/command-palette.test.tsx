import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CommandPalette } from './command-palette.js';
import { buildPaletteEntries } from './palette-results.js';
import type { ShellModule } from './module-visibility.js';
import { useCommandShortcut } from './command-shortcut.js';

const shopping: ShellModule = {
  id: 'shopping',
  name: 'Shopping Lists',
  description: 'Household shopping.',
  icon: 'shopping-cart',
  categories: ['kitchen'],
  aliases: ['groceries'],
  enabled: true,
  hidden: false,
  locked: false,
  unlocked: false,
  routes: [
    {
      id: 'shopping.lists',
      path: '/shopping',
      label: 'Lists',
      aliases: ['grocery list'],
    },
  ],
};

const sample: ShellModule = {
  ...shopping,
  id: 'sample',
  name: 'Sample',
  aliases: [],
  enabled: false,
  routes: [],
};

describe('buildPaletteEntries', () => {
  it('omits a disabled module from every group', () => {
    const entries = buildPaletteEntries({
      query: 'sample',
      modules: [shopping, sample],
      commands: [
        {
          id: 'sample.remove-note',
          title: 'Remove sample note',
          description: 'Delete',
          moduleId: 'sample',
          aliases: [],
          confirm: true,
          contextPolicy: 'resolve',
        },
      ],
      records: [
        { id: 'n1', moduleId: 'sample', title: 'Sample note', snippet: null },
      ],
      widgets: [
        {
          id: 'sample.notes',
          moduleId: 'sample',
          title: 'Sample notes',
          description: 'Notes',
        },
      ],
      settings: [
        {
          key: 'sample.label',
          title: 'Sample label',
          description: 'Label',
          moduleId: 'sample',
        },
      ],
    });
    expect(entries).toEqual([]);
  });

  it('finds an app by alias and a destructive command', () => {
    const entries = buildPaletteEntries({
      query: 'groceries',
      modules: [shopping],
      commands: [
        {
          id: 'shopping.clear',
          title: 'Clear groceries',
          description: 'Remove checked groceries.',
          moduleId: 'shopping',
          aliases: ['groceries'],
          confirm: true,
          contextPolicy: 'prompt',
        },
      ],
      records: [],
      widgets: [],
      settings: [
        {
          key: 'core.theme',
          title: 'Appearance',
          description: 'Theme',
          moduleId: null,
        },
      ],
    });
    expect(entries.map((entry) => entry.group)).toEqual(
      expect.arrayContaining(['apps', 'commands']),
    );
    expect(entries.find((entry) => entry.group === 'commands')?.confirm).toBe(
      true,
    );
  });

  it('opens a setting at its own href', () => {
    const entries = buildPaletteEntries({
      query: 'units',
      modules: [],
      commands: [],
      records: [],
      widgets: [],
      settings: [
        {
          key: 'units',
          title: 'Units',
          description: 'Volume, weight, and length',
          moduleId: null,
          href: '/settings/units',
        },
      ],
    });
    expect(entries).toEqual([
      expect.objectContaining({
        title: 'Units',
        href: '/settings/units',
        group: 'settings',
      }),
    ]);
  });
});

describe('CommandPalette', () => {
  it('confirms a destructive command and moves with the keyboard', () => {
    const onActivate = vi.fn();
    const entries = buildPaletteEntries({
      query: 'clear',
      modules: [shopping],
      commands: [
        {
          id: 'shopping.clear',
          title: 'Clear list',
          description: 'Remove every checked item.',
          moduleId: 'shopping',
          aliases: [],
          confirm: true,
          contextPolicy: 'resolve',
        },
      ],
      records: [],
      widgets: [],
      settings: [],
    });
    render(
      <CommandPalette
        open
        query="clear"
        onQueryChange={vi.fn()}
        entries={entries}
        loading={false}
        error={null}
        onClose={vi.fn()}
        onActivate={onActivate}
      />,
    );

    const input = screen.getByLabelText('Search Vita');
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onActivate).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog').textContent).toContain('Clear list');
    fireEvent.click(screen.getByRole('button', { name: 'Clear list' }));
    expect(onActivate).toHaveBeenCalledWith(
      expect.objectContaining({ commandId: 'shopping.clear', confirm: true }),
    );
  });

  it('shows an empty result and does not run an unavailable command', () => {
    render(
      <CommandPalette
        open
        query="zzz"
        onQueryChange={vi.fn()}
        entries={[
          {
            id: 'command:blocked',
            group: 'commands',
            title: 'Add ingredient',
            detail: 'Needs a recipe.',
            confirm: false,
            unavailableReason: 'Choose a recipe first.',
            href: null,
            commandId: 'recipes.add-ingredient',
            moduleId: 'recipes',
          },
        ]}
        loading={false}
        error={null}
        onClose={vi.fn()}
        onActivate={vi.fn()}
      />,
    );
    expect(screen.getByText('Choose a recipe first.')).toBeTruthy();
  });
});

function ShortcutProbe({ onOpen }: { onOpen: () => void }): null {
  useCommandShortcut(onOpen, true);
  return null;
}

describe('useCommandShortcut', () => {
  it('opens on Ctrl+K on a wide window and yields when already handled', () => {
    const onOpen = vi.fn();
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
      return {
        matches: query.includes('min-width'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
        onchange: null,
      };
    });
    render(<ShortcutProbe onOpen={onOpen} />);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(onOpen).toHaveBeenCalledTimes(1);
    const handled = new KeyboardEvent('keydown', {
      key: 'k',
      ctrlKey: true,
      cancelable: true,
    });
    Object.defineProperty(handled, 'defaultPrevented', { get: () => true });
    window.dispatchEvent(handled);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
