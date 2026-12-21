import type { ReactElement } from 'react';
import { classes } from './classes.js';
import { FieldError } from './field.js';
import { hitTarget } from './styles.js';

export interface SwitchProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
  error?: string;
  disabled?: boolean;
}

/**
 * On/off switch for a change that takes effect immediately.
 * Use a checkbox when the choice waits for a later submit.
 *
 * Keyboard: Tab focuses the switch. Enter and Space toggle it.
 * The accessible name is the label plus On or Off, and `aria-checked`
 * repeats the state, so color is not the only signal.
 * The target is at least 44 CSS pixels. `error` is an alert.
 * This component does not write `localStorage`.
 */
export function Switch({
  id,
  label,
  checked,
  onChange,
  description,
  error,
  disabled = false,
}: SwitchProps): ReactElement {
  const descriptionId =
    description === undefined ? undefined : `${id}-description`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [descriptionId, errorId]
    .filter((value): value is string => value !== undefined)
    .join(' ');

  return (
    <div>
      <button
        id={id}
        type="button"
        role="switch"
        className={classes(
          hitTarget,
          'inline-flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 text-base text-foreground disabled:opacity-60',
        )}
        aria-checked={checked}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy === '' ? undefined : describedBy}
        disabled={disabled}
        onClick={() => {
          onChange(!checked);
        }}
      >
        <span>{label}</span>
        <span className="inline-flex items-center gap-2">
          <span>{checked ? 'On' : 'Off'}</span>
          <span
            aria-hidden="true"
            className={classes(
              'inline-flex h-6 w-11 items-center rounded-full border border-line p-0.5',
              checked
                ? 'justify-end bg-foreground'
                : 'justify-start bg-background',
            )}
          >
            <span className="size-5 rounded-full bg-surface" />
          </span>
        </span>
      </button>
      {descriptionId === undefined ? null : (
        <p id={descriptionId} className="mt-1 text-sm leading-5 text-muted">
          {description}
        </p>
      )}
      {errorId === undefined || error === undefined ? null : (
        <FieldError id={errorId}>{error}</FieldError>
      )}
    </div>
  );
}
