import { useId, type ReactElement, type ReactNode } from 'react';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { LoadingState } from './loading-state.js';
import { RestrictedState } from './restricted-state.js';

export type WidgetStatus =
  | { kind: 'loading'; label?: string }
  | { kind: 'empty'; title: string; message: string }
  | { kind: 'error'; title: string; message: string; onRetry?: () => void }
  | { kind: 'restricted'; title: string; message: string }
  | { kind: 'ready' };

export interface WidgetFrameProps {
  title: string;
  status: WidgetStatus;
  actions?: ReactNode;
  children?: ReactNode;
}

/**
 * Chrome for a dashboard widget: title, actions, and one status.
 * The frame does not fetch. Restricted copy must not name hidden rows.
 * Keyboard: actions and the error retry button are ordinary buttons.
 * The section name is `title`. Ready content is `children`.
 */
export function WidgetFrame({
  title,
  status,
  actions,
  children,
}: WidgetFrameProps): ReactElement {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="rounded-lg border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id={titleId} className="text-lg font-semibold text-foreground">
          {title}
        </h2>
        {actions === undefined ? null : (
          <div className="flex flex-wrap gap-2">{actions}</div>
        )}
      </div>
      <div className="mt-3">
        {status.kind === 'loading' ? (
          <LoadingState label={status.label ?? 'Loading'} />
        ) : null}
        {status.kind === 'empty' ? (
          <EmptyState title={status.title} message={status.message} />
        ) : null}
        {status.kind === 'error' ? (
          <ErrorState
            title={status.title}
            message={status.message}
            onRetry={status.onRetry}
          />
        ) : null}
        {status.kind === 'restricted' ? (
          <RestrictedState title={status.title} message={status.message} />
        ) : null}
        {status.kind === 'ready' ? children : null}
      </div>
    </section>
  );
}
