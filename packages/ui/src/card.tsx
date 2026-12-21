import type { ReactElement, ReactNode } from 'react';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';

export interface CardProps {
  title?: string;
  children?: ReactNode;
  emptyTitle?: string;
  emptyMessage?: string;
  error?: string;
  onRetry?: () => void;
}

/**
 * A quiet surface for a group of content. Do not nest a page of controls
 * that should be a section of their own.
 * When `error` is set, the card shows `ErrorState` instead of the children.
 * When there are no children and `emptyMessage` is set, it shows `EmptyState`.
 * A retry button is keyboard operable. The heading name is `title` when set.
 * That title also names the section, so a titled card is a region.
 */
export function Card({
  title,
  children,
  emptyTitle = 'Nothing here',
  emptyMessage,
  error,
  onRetry,
}: CardProps): ReactElement {
  return (
    <section
      aria-label={title}
      className="rounded-lg border border-line bg-surface p-4"
    >
      {title === undefined ? null : (
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      )}
      <div className={title === undefined ? undefined : 'mt-3'}>
        {error !== undefined ? (
          <ErrorState
            title={title ?? 'Something went wrong'}
            message={error}
            onRetry={onRetry}
          />
        ) : children === undefined && emptyMessage !== undefined ? (
          <EmptyState title={emptyTitle} message={emptyMessage} />
        ) : (
          children
        )}
      </div>
    </section>
  );
}
