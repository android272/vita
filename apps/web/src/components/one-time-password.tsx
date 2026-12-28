'use client';

import { Field, inputClassName } from '@vita/ui';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { secondaryButtonClassName } from './form-controls';

export interface OneTimePasswordProps {
  password: string;
  /** Who the password belongs to, used in the heading. */
  accountLabel: string;
}

/**
 * Shows a password the server generated and will not return again.
 * The value stays on screen until the person leaves this step.
 */
export function OneTimePassword({
  password,
  accountLabel,
}: OneTimePasswordProps): ReactElement {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [password]);

  async function copyPassword(): Promise<void> {
    if (navigator.clipboard === undefined) {
      setCopyMessage(
        'Could not copy automatically. Select the password and copy it.',
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(password);
      setCopyMessage('Password copied.');
    } catch {
      setCopyMessage(
        'Could not copy automatically. Select the password and copy it.',
      );
    }
  }

  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <Field
        id={inputId}
        label={`Generated password for ${accountLabel}`}
        description="This password is shown once. Copy it now. Vita does not keep a copy and cannot show it again."
        filled
        alwaysRaised
      >
        {(field) => (
          <input
            {...field}
            ref={inputRef}
            readOnly
            value={password}
            spellCheck={false}
            autoComplete="off"
            data-vita-control=""
            className={inputClassName}
          />
        )}
      </Field>
      <button
        type="button"
        className={`${secondaryButtonClassName} mt-3`}
        onClick={() => {
          void copyPassword();
        }}
      >
        Copy password
      </button>
      {copyMessage === null ? null : (
        <p role="status" className="mt-2 text-sm text-muted">
          {copyMessage}
        </p>
      )}
    </div>
  );
}
