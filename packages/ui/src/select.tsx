'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { classes } from './classes.js';
import { Field, fieldLabelId } from './field.js';
import { Icon } from './icon.js';
import { moveEnabled } from './keyboard.js';
import { inputClassName, optionClassName, popupClassName } from './styles.js';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  id: string;
  label: string;
  labelContext?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (value: string) => void;
  description?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  placeholder?: string;
}

/**
 * Single-choice list. The parent owns `value`.
 * Keyboard: Enter, Space, or ArrowDown opens the list. Arrow keys move.
 * Enter selects. Escape closes and returns focus to the button.
 * Home and End jump. Disabled options are skipped.
 * An empty option list shows "No options" and does not change the value.
 * The accessible name is the field label. The button is at least 44 CSS pixels tall.
 */
export function Select({
  id,
  label,
  labelContext,
  value,
  options,
  onChange,
  description,
  error,
  required = false,
  disabled = false,
  name,
  placeholder = 'Choose',
}: SelectProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  assertOptions(options);
  const selected = options.find((option) => option.value === value);
  const filled = selected !== undefined || options.length === 0;

  useEffect(() => {
    if (!open) {
      return;
    }
    const option = document.getElementById(optionDomId(listId, activeIndex));
    if (option !== null) {
      option.focus();
      return;
    }
    document.getElementById(listId)?.focus();
  }, [activeIndex, listId, open]);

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
    return options[index]?.disabled !== true;
  }

  function close(restore: boolean): void {
    setOpen(false);
    if (restore) {
      buttonRef.current?.focus();
    }
  }

  function openWith(key: string): void {
    const current = options.findIndex((option) => option.value === value);
    if (key === 'Enter' || key === ' ' || key === 'selected') {
      const selectedIndex = current >= 0 ? current : 0;
      setActiveIndex(
        enabled(selectedIndex)
          ? selectedIndex
          : (moveEnabled(-1, options.length, 'ArrowDown', enabled) ?? 0),
      );
      setOpen(true);
      return;
    }
    const next = moveEnabled(current, options.length, key, enabled);
    setActiveIndex(next ?? (current >= 0 ? current : 0));
    setOpen(true);
  }

  function choose(index: number): void {
    const option = options[index];
    if (option === undefined || option.disabled === true) {
      return;
    }
    onChange(option.value);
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
  }

  function onButtonClick(event: ReactMouseEvent<HTMLButtonElement>): void {
    if (event.detail === 0) {
      return;
    }
    if (open) {
      close(true);
      return;
    }
    openWith('selected');
  }

  function onOptionKeyDown(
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
    const next = moveEnabled(index, options.length, event.key, enabled);
    if (next === null) {
      return;
    }
    event.preventDefault();
    setActiveIndex(next);
  }

  return (
    <Field
      id={id}
      label={label}
      labelContext={labelContext}
      description={description}
      error={error}
      required={required}
      filled={filled}
    >
      {(field) => (
        <div ref={rootRef} className="relative">
          {name === undefined ? null : (
            <input type="hidden" name={name} value={value} />
          )}
          <SelectButton
            buttonRef={buttonRef}
            field={field}
            disabled={disabled}
            open={open}
            listId={listId}
            selectedLabel={selected?.label}
            emptyLabel={options.length === 0 ? 'No options' : placeholder}
            filled={filled}
            onKeyDown={onButtonKeyDown}
            onClick={onButtonClick}
          />
          {open ? (
            <div
              id={listId}
              role="listbox"
              aria-labelledby={fieldLabelId(id)}
              tabIndex={-1}
              className={popupClassName}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  close(true);
                }
              }}
            >
              {options.length === 0 ? (
                <p role="status" className="px-3 py-2 text-muted">
                  No options.
                </p>
              ) : (
                options.map((option, index) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={option.value}
                      id={optionDomId(listId, index)}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={
                        option.disabled === true ? true : undefined
                      }
                      disabled={option.disabled === true}
                      tabIndex={index === activeIndex ? 0 : -1}
                      className={classes(
                        optionClassName,
                        isSelected ? 'bg-background font-medium' : undefined,
                      )}
                      onClick={() => {
                        choose(index);
                      }}
                      onKeyDown={(event) => {
                        onOptionKeyDown(event, index);
                      }}
                    >
                      <span>{option.label}</span>
                      {isSelected ? <span>Selected</span> : null}
                    </button>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      )}
    </Field>
  );
}

function SelectButton({
  buttonRef,
  field,
  disabled,
  open,
  listId,
  selectedLabel,
  emptyLabel,
  filled,
  onKeyDown,
  onClick,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  field: {
    id: string;
    'aria-invalid': true | undefined;
    'aria-describedby': string | undefined;
    'aria-required': true | undefined;
  };
  disabled: boolean;
  open: boolean;
  listId: string;
  selectedLabel: string | undefined;
  emptyLabel: string;
  filled: boolean;
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}): ReactElement {
  return (
    <button
      ref={buttonRef}
      id={field.id}
      type="button"
      data-vita-control=""
      data-filled={filled ? 'true' : 'false'}
      className={classes(
        inputClassName,
        'flex items-center justify-between gap-2 text-left',
      )}
      disabled={disabled}
      aria-invalid={field['aria-invalid']}
      aria-describedby={field['aria-describedby']}
      aria-required={field['aria-required']}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={listId}
      onKeyDown={onKeyDown}
      onClick={onClick}
    >
      {selectedLabel === undefined ? (
        <span className="vita-field-placeholder text-muted">{emptyLabel}</span>
      ) : (
        <span>{selectedLabel}</span>
      )}
      <Icon icon={ChevronDown} size={20} />
    </button>
  );
}

function optionDomId(listId: string, index: number): string {
  return `${listId}-option-${index}`;
}

function assertOptions(options: readonly SelectOption[]): void {
  const seen = new Set<string>();
  for (const option of options) {
    if (seen.has(option.value)) {
      throw new Error(
        `Select option "${option.value}" is listed more than once.`,
      );
    }
    seen.add(option.value);
  }
}
