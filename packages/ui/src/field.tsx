'use client';

import type { ReactElement } from 'react';
import { CircleAlert } from 'lucide-react';
import { useFormMarkerMode } from './form.js';
import { Icon } from './icon.js';
import { inputClassName } from './styles.js';

export interface FieldBindings {
  id: string;
  required: boolean;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
  'aria-required': true | undefined;
}

export interface FieldProps {
  id: string;
  label: string;
  description?: string;
  error?: string;
  required?: boolean;
  children: (field: FieldBindings) => ReactElement;
}

/**
 * Label, description, and error for one control.
 * The accessible name is the label. Required controls set `aria-required`.
 * Visual markers follow the nearest form marker mode and never use danger
 * color. The description and error are tied to the control with
 * `aria-describedby`. This component does not write `localStorage`.
 */
export function Field({
  id,
  label,
  description,
  error,
  required = false,
  children,
}: FieldProps): ReactElement {
  const markerMode = useFormMarkerMode();
  const labelId = `${id}-label`;
  const descriptionId =
    description === undefined ? undefined : `${id}-description`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [descriptionId, errorId]
    .filter((value): value is string => value !== undefined)
    .join(' ');

  return (
    <div>
      <label
        id={labelId}
        htmlFor={id}
        className="text-sm font-medium text-foreground"
      >
        {label}
        <FieldMarker required={required} mode={markerMode} />
      </label>
      {descriptionId === undefined ? null : (
        <p id={descriptionId} className="mt-1 text-sm leading-5 text-muted">
          {description}
        </p>
      )}
      {children({
        id,
        required,
        'aria-invalid': error === undefined ? undefined : true,
        'aria-describedby': describedBy === '' ? undefined : describedBy,
        'aria-required': required ? true : undefined,
      })}
      {errorId === undefined || error === undefined ? null : (
        <FieldError id={errorId}>{error}</FieldError>
      )}
    </div>
  );
}

export interface FieldErrorProps {
  id: string;
  children: string;
}

/**
 * Field error. The icon and the sentence both carry the message, so color
 * is not the only signal. `id` is what the control's `aria-describedby` uses.
 * The paragraph has `role="alert"`.
 */
export function FieldError({ id, children }: FieldErrorProps): ReactElement {
  return (
    <p
      id={id}
      role="alert"
      className="mt-1 flex items-start gap-2 text-sm font-medium text-danger"
    >
      <Icon icon={CircleAlert} size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export interface InputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  type?: 'text' | 'email' | 'password' | 'search' | 'url';
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
  spellCheck?: boolean;
  inputMode?:
    'text' | 'decimal' | 'numeric' | 'tel' | 'email' | 'url' | 'search';
  /** Native datalist id. Suggestions stay optional; any typed value is kept. */
  list?: string;
}

/**
 * Single-line text field. The parent owns the value.
 * Keyboard: the native input. Tab focuses it. Typing changes the value.
 * Empty is an empty string. `error` renders `FieldError` and sets `aria-invalid`.
 * The accessible name is the label.
 */
export function Input({
  id,
  label,
  value,
  onChange,
  description,
  error,
  required = false,
  disabled = false,
  name,
  type = 'text',
  autoComplete,
  placeholder,
  maxLength,
  spellCheck,
  inputMode,
  list,
}: InputProps): ReactElement {
  return (
    <Field
      id={id}
      label={label}
      description={description}
      error={error}
      required={required}
    >
      {(field) => (
        <input
          {...field}
          name={name}
          type={type}
          value={value}
          disabled={disabled}
          autoComplete={autoComplete}
          placeholder={placeholder}
          maxLength={maxLength}
          spellCheck={spellCheck}
          inputMode={inputMode}
          list={list}
          className={inputClassName}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </Field>
  );
}

export interface TextareaProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
}

/**
 * Multiline text. The parent owns the value.
 * Keyboard: Tab focuses it. Typing changes the value. Enter inserts a line break.
 * `error` renders `FieldError` and sets `aria-invalid`.
 * The accessible name is the label. This component does not write `localStorage`.
 */
export function Textarea({
  id,
  label,
  value,
  onChange,
  description,
  error,
  required = false,
  disabled = false,
  name,
  rows = 4,
  maxLength,
  placeholder,
}: TextareaProps): ReactElement {
  return (
    <Field
      id={id}
      label={label}
      description={description}
      error={error}
      required={required}
    >
      {(field) => (
        <textarea
          {...field}
          name={name}
          rows={rows}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={maxLength}
          className={`${inputClassName} py-2`}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </Field>
  );
}

export function fieldLabelId(id: string): string {
  return `${id}-label`;
}

function FieldMarker({
  required,
  mode,
}: {
  required: boolean;
  mode: ReturnType<typeof useFormMarkerMode>;
}): ReactElement | null {
  if (mode === 'required' && required) {
    return (
      <span aria-hidden="true" className="text-muted">
        {' '}
        *
      </span>
    );
  }
  if (mode === 'optional' && !required) {
    return <span className="text-muted"> (optional)</span>;
  }
  return null;
}
