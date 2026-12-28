'use client';

import { Field, Input, inputClassName as uiInputClassName } from '@vita/ui';
import type { ReactElement, ReactNode } from 'react';

export const inputClassName = uiInputClassName;

export const primaryButtonClassName =
  'inline-flex min-h-12 items-center justify-center rounded-lg bg-foreground px-4 font-medium text-background disabled:opacity-60';

export const secondaryButtonClassName =
  'inline-flex min-h-12 items-center justify-center rounded-lg border border-line bg-surface px-4 font-medium text-foreground disabled:opacity-60';

export interface FormFieldBindings {
  id: string;
  required: boolean;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
  'aria-required': true | undefined;
}

export interface FormFieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  filled?: boolean;
  alwaysRaised?: boolean;
  children: (field: FormFieldBindings) => ReactElement;
}

export function FormField({
  id,
  label,
  hint,
  error,
  required = false,
  filled,
  alwaysRaised,
  children,
}: FormFieldProps): ReactElement {
  return (
    <Field
      id={id}
      label={label}
      description={hint}
      error={error}
      required={required}
      filled={filled}
      alwaysRaised={alwaysRaised}
    >
      {children}
    </Field>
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
  required?: boolean;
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
  required = false,
  type = 'text',
  autoComplete,
  maxLength,
  spellCheck,
}: TextFieldProps): ReactElement {
  return (
    <Input
      id={id}
      label={label}
      name={name}
      value={value}
      description={hint}
      error={error}
      required={required}
      type={type}
      autoComplete={autoComplete}
      maxLength={maxLength}
      spellCheck={spellCheck}
      onChange={onChange}
    />
  );
}
