'use client';

import { useId, useState, type ReactElement } from 'react';
import { classes } from './classes.js';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { moveEnabled } from './keyboard.js';
import { optionClassName } from './styles.js';

export interface ListItem {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface ListProps {
  /** Accessible name of the list. */
  label: string;
  items: readonly ListItem[];
  /** Omit to let the list remember the selection itself. */
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  emptyTitle?: string;
  emptyMessage?: string;
  error?: string;
  onRetry?: () => void;
}

/**
 * A single-column list. Selection is the word "Selected" plus `aria-selected`,
 * not color alone. Keyboard: Tab reaches the selected row. Arrow keys move
 * the selection. Enter and Space select the focused row. Home and End jump.
 * Disabled rows are skipped. An empty list shows `EmptyState`. `error`
 * replaces the rows with `ErrorState`. Duplicate ids throw.
 */
export function List({
  label,
  items,
  selectedId,
  onSelect,
  emptyTitle = 'Nothing here',
  emptyMessage = 'There is nothing to show yet.',
  error,
  onRetry,
}: ListProps): ReactElement {
  const baseId = useId();
  const [internalId, setInternalId] = useState<string | null>(null);
  assertItems(items);
  const currentId = selectedId === undefined ? internalId : selectedId;

  function choose(id: string): void {
    const item = items.find((entry) => entry.id === id);
    if (item === undefined || item.disabled === true) {
      return;
    }
    if (selectedId === undefined) {
      setInternalId(id);
    }
    onSelect?.(id);
  }

  if (error !== undefined) {
    return (
      <ErrorState
        title="Could not show this list"
        message={error}
        onRetry={onRetry}
      />
    );
  }

  if (items.length === 0) {
    return <EmptyState title={emptyTitle} message={emptyMessage} />;
  }

  const selectedIndex = items.findIndex((item) => item.id === currentId);
  const firstEnabled = items.findIndex((item) => item.disabled !== true);

  return (
    <div role="listbox" aria-label={label} className="flex flex-col gap-1">
      {items.map((item, index) => {
        const selected = item.id === currentId;
        const tabStop =
          selected || (selectedIndex < 0 && index === firstEnabled);
        return (
          <button
            key={item.id}
            id={`${baseId}-${item.id}`}
            type="button"
            role="option"
            aria-selected={selected}
            disabled={item.disabled === true}
            tabIndex={tabStop ? 0 : -1}
            className={classes(
              optionClassName,
              'rounded-lg border border-line bg-surface',
              selected ? 'border-foreground' : undefined,
            )}
            onClick={() => {
              choose(item.id);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                choose(item.id);
                return;
              }
              const next = moveEnabled(
                index,
                items.length,
                event.key,
                (itemIndex) => items[itemIndex]?.disabled !== true,
              );
              if (next === null) {
                return;
              }
              const nextItem = items[next];
              if (nextItem === undefined) {
                return;
              }
              event.preventDefault();
              choose(nextItem.id);
              document.getElementById(`${baseId}-${nextItem.id}`)?.focus();
            }}
          >
            <span className="flex min-w-0 flex-col text-left">
              <span>{item.label}</span>
              {item.description === undefined ? null : (
                <span className="text-sm text-muted">{item.description}</span>
              )}
            </span>
            {selected ? <span>Selected</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function assertItems(items: readonly ListItem[]): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (item.id.trim() === '') {
      throw new Error('List item id must not be empty.');
    }
    if (seen.has(item.id)) {
      throw new Error(`List item "${item.id}" is listed more than once.`);
    }
    seen.add(item.id);
  }
}
