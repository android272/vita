import { useId, type ReactElement, type ReactNode } from 'react';
import { FieldError } from './field.js';

export interface PageHeaderProps {
  title: string;
  description?: string;
  /** Page actions. Each action needs its own accessible name. */
  actions?: ReactNode;
  /** Shown when the page has no records yet. */
  emptyMessage?: string;
  /** Recoverable problem for the page. */
  error?: string;
}

/**
 * The title of a module page. One `h1`.
 * Keyboard users reach `actions` in tab order after the skip link and nav.
 * The accessible name of the page heading is `title`.
 * `emptyMessage` is a status. `error` is an alert with an icon and text.
 */
export function PageHeader({
  title,
  description,
  actions,
  emptyMessage,
  error,
}: PageHeaderProps): ReactElement {
  const errorId = useId();
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {actions === undefined ? null : (
          <div className="flex flex-wrap gap-2">{actions}</div>
        )}
      </div>
      {description === undefined ? null : (
        <p className="max-w-2xl leading-7 text-muted">{description}</p>
      )}
      {emptyMessage === undefined ? null : (
        <p role="status" className="max-w-2xl text-muted">
          {emptyMessage}
        </p>
      )}
      {error === undefined ? null : (
        <FieldError id={errorId}>{error}</FieldError>
      )}
    </header>
  );
}
