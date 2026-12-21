import { useEffect, useId, useState, type ReactElement } from 'react';
import { classes } from './classes.js';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { LoadingState } from './loading-state.js';
import { Overlay } from './overlay.js';
import {
  PALETTE_GROUPS,
  paletteGroupLabel,
  type PaletteEntry,
  type PaletteGroupId,
} from './palette-results.js';

export interface CommandPaletteProps {
  open: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  entries: readonly PaletteEntry[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onActivate: (entry: PaletteEntry) => void;
  onRetry?: () => void;
}

/**
 * Searches apps, destinations, records, commands, settings, and widgets.
 * Matching does not run a command. A destructive command asks first.
 */
export function CommandPalette({
  open,
  query,
  onQueryChange,
  entries,
  loading,
  error,
  onClose,
  onActivate,
  onRetry,
}: CommandPaletteProps): ReactElement | null {
  const listId = useId();
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState<PaletteEntry | null>(null);
  const safeActive = entries.length === 0 ? 0 : active % entries.length;

  useEffect(() => {
    setActive(0);
    setPending(null);
  }, [query, open]);

  function choose(entry: PaletteEntry): void {
    if (entry.unavailableReason !== null) {
      return;
    }
    if (entry.confirm) {
      setPending(entry);
      return;
    }
    onActivate(entry);
  }

  return (
    <Overlay open={open} title="Search" onClose={onClose}>
      <div data-palette>
        <label className="block text-sm font-medium" htmlFor="vita-palette">
          Search Vita
        </label>
        <input
          id="vita-palette"
          data-autofocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((index) =>
                entries.length === 0 ? 0 : (index + 1) % entries.length,
              );
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((index) =>
                entries.length === 0
                  ? 0
                  : (index - 1 + entries.length) % entries.length,
              );
            } else if (event.key === 'Home') {
              event.preventDefault();
              setActive(0);
            } else if (event.key === 'End') {
              event.preventDefault();
              setActive(Math.max(entries.length - 1, 0));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              const entry = entries[safeActive];
              if (entry !== undefined) {
                choose(entry);
              }
            }
          }}
          className="mt-1 min-h-12 w-full rounded-lg border border-line bg-background px-3"
        />
        {loading ? <LoadingState label="Searching" /> : null}
        {error !== null ? (
          <div className="mt-3">
            <ErrorState
              title="Search failed"
              message={error}
              onRetry={onRetry}
            />
          </div>
        ) : null}
        {error === null && !loading && entries.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              title="No results"
              message="Try an app name, an alias such as groceries, or a command."
            />
          </div>
        ) : null}
        <div
          id={listId}
          role="listbox"
          aria-label="Search results"
          className="mt-3"
        >
          {PALETTE_GROUPS.map((group) => {
            const groupEntries = entries.filter(
              (entry) => entry.group === group,
            );
            if (groupEntries.length === 0) {
              return null;
            }
            return (
              <section key={group} aria-label={paletteGroupLabel(group)}>
                <h3 className="mt-3 text-sm font-semibold text-muted">
                  {paletteGroupLabel(group)}
                </h3>
                <ul className="mt-1 flex flex-col gap-1">
                  {groupEntries.map((entry) => {
                    const index = entries.indexOf(entry);
                    const selected = index === safeActive;
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          id={`${listId}-${index}`}
                          className={classes(
                            'flex min-h-12 w-full flex-col items-start justify-center rounded-lg px-3 text-left',
                            selected ? 'bg-foreground/10' : '',
                          )}
                          onClick={() => {
                            choose(entry);
                          }}
                        >
                          <span className="font-medium">{entry.title}</span>
                          <span className="text-sm text-muted">
                            {entry.detail}
                          </span>
                          {entry.unavailableReason === null ? null : (
                            <span className="text-sm">
                              {entry.unavailableReason}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
        {pending === null ? null : (
          <ConfirmCommand
            entry={pending}
            onCancel={() => {
              setPending(null);
            }}
            onConfirm={() => {
              const entry = pending;
              setPending(null);
              onActivate(entry);
            }}
          />
        )}
      </div>
    </Overlay>
  );
}

function ConfirmCommand({
  entry,
  onCancel,
  onConfirm,
}: {
  entry: PaletteEntry;
  onCancel: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <div
      role="alertdialog"
      aria-labelledby="palette-confirm-title"
      className="mt-4 rounded-lg border border-line bg-background p-4"
    >
      <p id="palette-confirm-title" className="font-semibold">
        {entry.title}?
      </p>
      <p className="mt-1 text-muted">
        This action is hard to undo. Confirm before it runs.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="inline-flex min-h-12 items-center rounded-lg border border-line px-4"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="inline-flex min-h-12 items-center rounded-lg bg-foreground px-4 font-medium text-background"
          onClick={onConfirm}
        >
          {entry.title}
        </button>
      </div>
    </div>
  );
}

export type { PaletteGroupId };
