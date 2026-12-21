import type { ReactElement } from 'react';
import { classes } from './classes.js';
import { FieldError } from './field.js';
import { hitTarget } from './styles.js';

export interface CheckboxProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
  error?: string;
  disabled?: boolean;
  name?: string;
}

/**
 * Boolean checkbox. The parent owns `checked`.
 * Keyboard: the native checkbox. Tab focuses it. Space toggles it.
 * The accessible name is the label text. The label row is at least
 * 44 CSS pixels in both directions. `error` sets `aria-invalid` and
 * shows `FieldError`. This component does not write `localStorage`.
 */
export function Checkbox({
  id,
  label,
  checked,
  onChange,
  description,
  error,
  disabled = false,
  name,
}: CheckboxProps): ReactElement {
  const descriptionId =
    description === undefined ? undefined : `${id}-description`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [descriptionId, errorId]
    .filter((value): value is string => value !== undefined)
    .join(' ');

  return (
    <div>
      <label
        className={classes(
          hitTarget,
          'inline-flex items-center gap-3 text-base text-foreground',
        )}
      >
        <input
          id={id}
          name={name}
          type="checkbox"
          className="size-5"
          checked={checked}
          disabled={disabled}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
        />
        <span>{label}</span>
      </label>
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
