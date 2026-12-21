'use client';

import {
  useId,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { classes } from './classes.js';
import { FieldError } from './field.js';
import { moveEnabled } from './keyboard.js';
import { hitTarget } from './styles.js';

export interface TabItem {
  id: string;
  label: string;
  children: ReactNode;
  disabled?: boolean;
  /** Replaces the panel contents. The sentence is the error, not color alone. */
  error?: string;
}

export interface TabsProps {
  /** Accessible name of the tab list. */
  label: string;
  tabs: readonly TabItem[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  orientation?: 'horizontal' | 'vertical';
  /** Error for the whole control, shown above the tabs. */
  error?: string;
}

/**
 * In-page sections. Do not use tabs for a short yes/no choice.
 * Keyboard: Arrow keys move between enabled tabs and select them.
 * Home and End jump. Tab leaves the tab list for the panel.
 * Only the selected tab is in the tab sequence.
 * An empty tab list shows "No sections" and has no tab stop.
 * The accessible name of each tab is its label. The list name is `label`.
 */
export function Tabs({
  label,
  tabs,
  value,
  defaultValue,
  onChange,
  orientation = 'horizontal',
  error,
}: TabsProps): ReactElement {
  const baseId = useId();
  const errorId = `${baseId}-error`;
  const firstEnabled = tabs.find((tab) => tab.disabled !== true)?.id ?? null;
  const [uncontrolled, setUncontrolled] = useState<string | null>(
    defaultValue ?? firstEnabled,
  );
  const selectedId = value ?? uncontrolled;
  const selected =
    tabs.find((tab) => tab.id === selectedId && tab.disabled !== true) ??
    tabs.find((tab) => tab.disabled !== true);

  function select(id: string): void {
    const tab = tabs.find((item) => item.id === id);
    if (tab === undefined || tab.disabled === true) {
      return;
    }
    if (value === undefined) {
      setUncontrolled(id);
    }
    onChange?.(id);
  }

  if (tabs.length === 0) {
    return (
      <div>
        {error === undefined ? null : (
          <FieldError id={errorId}>{error}</FieldError>
        )}
        <p role="status" className="text-base text-muted">
          No sections.
        </p>
      </div>
    );
  }

  function onKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    const key = tabMoveKey(event.key, orientation);
    if (key === null) {
      return;
    }
    const next = moveEnabled(
      index,
      tabs.length,
      key,
      (itemIndex) => tabs[itemIndex]?.disabled !== true,
    );
    if (next === null) {
      return;
    }
    const tab = tabs[next];
    if (tab === undefined) {
      return;
    }
    event.preventDefault();
    select(tab.id);
    document.getElementById(tabDomId(baseId, tab.id))?.focus();
  }

  return (
    <div>
      {error === undefined ? null : (
        <FieldError id={errorId}>{error}</FieldError>
      )}
      <div
        role="tablist"
        aria-label={label}
        aria-orientation={orientation}
        className={classes(
          'flex gap-1',
          orientation === 'vertical'
            ? 'flex-col'
            : 'flex-row border-b border-line',
        )}
      >
        {tabs.map((tab, index) => {
          const isSelected = selected?.id === tab.id;
          return (
            <button
              key={tab.id}
              id={tabDomId(baseId, tab.id)}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={panelDomId(baseId, tab.id)}
              aria-disabled={tab.disabled === true ? true : undefined}
              disabled={tab.disabled === true}
              tabIndex={
                isSelected || (selected === undefined && index === 0) ? 0 : -1
              }
              className={classes(
                hitTarget,
                'px-4 text-base',
                isSelected
                  ? 'border-b-2 border-foreground font-semibold text-foreground'
                  : 'text-muted',
              )}
              onClick={() => {
                select(tab.id);
              }}
              onKeyDown={(event) => {
                onKeyDown(event, index);
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {selected === undefined ? (
        <p role="status" className="mt-4 text-muted">
          No section is selected.
        </p>
      ) : (
        <div
          role="tabpanel"
          id={panelDomId(baseId, selected.id)}
          aria-labelledby={tabDomId(baseId, selected.id)}
          tabIndex={0}
          className="mt-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {selected.error === undefined ? (
            selected.children
          ) : (
            <FieldError id={`${baseId}-panel-error`}>
              {selected.error}
            </FieldError>
          )}
        </div>
      )}
    </div>
  );
}

function tabMoveKey(
  key: string,
  orientation: 'horizontal' | 'vertical',
): string | null {
  if (key === 'Home' || key === 'End') {
    return key;
  }
  if (
    orientation === 'horizontal' &&
    (key === 'ArrowLeft' || key === 'ArrowRight')
  ) {
    return key;
  }
  if (
    orientation === 'vertical' &&
    (key === 'ArrowUp' || key === 'ArrowDown')
  ) {
    return key;
  }
  return null;
}

function tabDomId(baseId: string, id: string): string {
  return `${baseId}-tab-${id}`;
}

function panelDomId(baseId: string, id: string): string {
  return `${baseId}-panel-${id}`;
}
