import type { ReactElement, ReactNode } from 'react';

export const inputClassName =
  'mt-1 min-h-12 w-full rounded-lg border border-line bg-surface px-3 text-base text-foreground';

export const primaryButtonClassName =
  'inline-flex min-h-12 items-center justify-center rounded-lg bg-foreground px-4 font-medium text-background disabled:opacity-60';

export const secondaryButtonClassName =
  'inline-flex min-h-12 items-center justify-center rounded-lg border border-line bg-surface px-4 font-medium text-foreground disabled:opacity-60';

export interface FormFieldBindings {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
}

export interface FormFieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: (field: FormFieldBindings) => ReactElement;
}

export function FormField({
  id,
  label,
  hint,
  error,
  children,
}: FormFieldProps): ReactElement {
  const hintId = hint === undefined ? undefined : `${id}-hint`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [hintId, errorId].filter(isId).join(' ');

  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {hintId === undefined ? null : (
        <p id={hintId} className="mt-1 text-sm leading-5 text-muted">
          {hint}
        </p>
      )}
      {children({
        id,
        'aria-invalid': error === undefined ? undefined : true,
        'aria-describedby': describedBy === '' ? undefined : describedBy,
      })}
      {errorId === undefined ? null : (
        <p id={errorId} role="alert" className="mt-1 text-sm font-medium">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormAlert({
  message,
}: {
  message: string | null;
}): ReactElement | null {
  if (message === null || message.trim() === '') {
    return null;
  }
  return (
    <p
      role="alert"
      className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-danger"
    >
      {message}
    </p>
  );
}

export function FormStatus({
  message,
}: {
  message: string | null;
}): ReactElement | null {
  if (message === null || message.trim() === '') {
    return null;
  }
  return (
    <p role="status" className="text-sm text-muted">
      {message}
    </p>
  );
}

export function FieldStack({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  return <div className="flex flex-col gap-4">{children}</div>;
}

export interface TextFieldProps {
  id: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  type?: 'text' | 'email' | 'password';
  autoComplete?: string;
  maxLength?: number;
  spellCheck?: boolean;
}

export function TextField({
  id,
  label,
  name,
  value,
  onChange,
  hint,
  error,
  type = 'text',
  autoComplete,
  maxLength,
  spellCheck,
}: TextFieldProps): ReactElement {
  return (
    <FormField id={id} label={label} hint={hint} error={error}>
      {(field) => (
        <input
          {...field}
          name={name}
          type={type}
          value={value}
          autoComplete={autoComplete}
          maxLength={maxLength}
          spellCheck={spellCheck}
          className={inputClassName}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      )}
    </FormField>
  );
}

function isId(value: string | undefined): value is string {
  return value !== undefined;
}
