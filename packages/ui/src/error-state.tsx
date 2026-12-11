import type { ReactElement } from 'react';

export interface ErrorStateProps {
  title: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({
  title,
  message,
  onRetry,
}: ErrorStateProps): ReactElement {
  return (
    <div
      role="alert"
      className="max-w-xl rounded-lg border border-line bg-surface px-4 py-3"
    >
      <p className="text-base font-semibold text-foreground">{title}</p>
      <p className="mt-1 break-words text-base leading-6 text-muted">
        {message}
      </p>
      {onRetry === undefined ? null : (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex min-h-12 items-center rounded-lg bg-foreground px-4 font-medium text-background"
        >
          Try again
        </button>
      )}
    </div>
  );
}
