'use client';

import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { inputClassName, secondaryButtonClassName } from './form-controls';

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
  const hintId = useId();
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
      <label htmlFor={inputId} className="text-sm font-medium">
        Generated password for {accountLabel}
      </label>
      <p id={hintId} className="mt-1 text-sm leading-5 text-muted">
        This password is shown once. Copy it now. Vita does not keep a copy and
        cannot show it again.
      </p>
      <input
        ref={inputRef}
        id={inputId}
        readOnly
        value={password}
        aria-describedby={hintId}
        spellCheck={false}
        autoComplete="off"
        className={inputClassName}
      />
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
