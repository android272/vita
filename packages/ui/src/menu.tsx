'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from 'react';
import { classes } from './classes.js';
import { moveEnabled } from './keyboard.js';
import { Button } from './button.js';
import { popupClassName, optionClassName } from './styles.js';

export interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}

export interface MenuProps {
  /** Accessible name of the menu button. Visible text. */
  label: string;
  items: readonly MenuItem[];
  /** Shown when `items` is empty. */
  emptyMessage?: string;
}

/**
 * Action menu. Do not put navigation destinations here; use links.
 * Keyboard: Enter, Space, or ArrowDown opens it. Arrow keys move.
 * Enter or Space runs the item and closes the menu. Escape closes it
 * and returns focus to the button. An empty menu shows `emptyMessage`
 * and does not run an action. Disabled items are skipped.
 */
export function Menu({
  label,
  items,
  emptyMessage = 'No actions.',
}: MenuProps): ReactElement {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const item = document.getElementById(itemDomId(menuId, activeIndex));
    if (item !== null) {
      item.focus();
      return;
    }
    document.getElementById(menuId)?.focus();
  }, [activeIndex, menuId, open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      const target = event.target;
      if (!(target instanceof Node) || rootRef.current === null) {
        return;
      }
      if (!rootRef.current.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  function enabled(index: number): boolean {
    return items[index]?.disabled !== true;
  }

  function close(restore: boolean): void {
    setOpen(false);
    if (restore) {
      buttonRef.current?.focus();
    }
  }

  function openWith(key: string): void {
    const next = moveEnabled(
      -1,
      items.length,
      key === 'Enter' || key === ' ' || key === 'ArrowDown' ? 'ArrowDown' : key,
      enabled,
    );
    setActiveIndex(next ?? 0);
    setOpen(true);
  }

  function choose(index: number): void {
    const item = items[index];
    if (item === undefined || item.disabled === true) {
      return;
    }
    item.onSelect();
    close(true);
  }

  function onButtonKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>): void {
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Home' ||
      event.key === 'End' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      if (open && (event.key === 'Enter' || event.key === ' ')) {
        close(true);
        return;
      }
      openWith(event.key);
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close(true);
    }
  }

  function onButtonClick(event: ReactMouseEvent<HTMLButtonElement>): void {
    if (event.detail === 0) {
      return;
    }
    if (open) {
      close(true);
      return;
    }
    openWith('ArrowDown');
  }

  function onItemKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(index);
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    const next = moveEnabled(index, items.length, event.key, enabled);
    if (next === null) {
      return;
    }
    event.preventDefault();
    setActiveIndex(next);
  }

  return (
    <div ref={rootRef} className="relative">
      <Button
        ref={buttonRef}
        type="button"
        variant="secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onKeyDown={onButtonKeyDown}
        onClick={onButtonClick}
      >
        {label}
      </Button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          className={classes(popupClassName, 'min-w-full')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close(true);
            }
          }}
        >
          {items.length === 0 ? (
            <p role="status" className="px-3 py-2 text-muted">
              {emptyMessage}
            </p>
          ) : (
            items.map((item, index) => (
              <button
                key={item.id}
                id={itemDomId(menuId, index)}
                type="button"
                role="menuitem"
                tabIndex={index === activeIndex ? 0 : -1}
                disabled={item.disabled === true}
                className={optionClassName}
                onClick={() => {
                  choose(index);
                }}
                onKeyDown={(event) => {
                  onItemKeyDown(event, index);
                }}
              >
                {item.label}
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function itemDomId(menuId: string, index: number): string {
  return `${menuId}-item-${index}`;
}
