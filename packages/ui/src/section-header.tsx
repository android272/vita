import { useId, type ReactElement, type ReactNode } from 'react';
import { FieldError } from './field.js';

export interface SectionHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Heading level inside a page that already has an `h1`. */
  level?: 2 | 3;
  emptyMessage?: string;
  error?: string;
}

/**
 * A section title under a page header. Defaults to `h2`.
 * Keyboard users reach `actions` in tab order.
 * The accessible name is `title`. `emptyMessage` is a status. `error` is an alert.
 */
export function SectionHeader({
  title,
  description,
  actions,
  level = 2,
  emptyMessage,
  error,
}: SectionHeaderProps): ReactElement {
  const errorId = useId();
  const Heading = level === 3 ? 'h3' : 'h2';
  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Heading className="text-xl font-semibold text-foreground">
          {title}
        </Heading>
        {actions === undefined ? null : (
          <div className="flex flex-wrap gap-2">{actions}</div>
        )}
      </div>
      {description === undefined ? null : (
        <p className="max-w-2xl leading-6 text-muted">{description}</p>
      )}
      {emptyMessage === undefined ? null : (
        <p role="status" className="text-muted">
          {emptyMessage}
        </p>
      )}
      {error === undefined ? null : (
        <FieldError id={errorId}>{error}</FieldError>
      )}
    </header>
  );
}
