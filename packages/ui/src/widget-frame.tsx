import type { ReactElement } from 'react';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { LoadingState } from './loading-state.js';

export type WidgetFrameState =
  'loading' | 'empty' | 'error' | 'restricted' | 'ready';

export interface WidgetFrameRow {
  id: string;
  title: string;
  snippet: string | null;
}

export interface WidgetFrameProps {
  title: string;
  description: string;
  state: WidgetFrameState;
  message: string | null;
  rows: readonly WidgetFrameRow[];
  onRetry?: () => void;
}

/**
 * Dashboard frame. The module fills the ready rows.
 * Restricted copy does not name a hidden record.
 * `message` explains a gap, such as a disabled module the widget can skip.
 */
export function WidgetFrame({
  title,
  description,
  state,
  message,
  rows,
  onRetry,
}: WidgetFrameProps): ReactElement {
  return (
    <section
      aria-label={title}
      className="flex min-h-36 flex-col gap-3 rounded-lg border border-line bg-surface p-4"
    >
      <header>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted">{description}</p>
      </header>
      {state === 'loading' ? <LoadingState label={`Loading ${title}`} /> : null}
      {state === 'error' ? (
        <ErrorState
          title={`${title} could not be loaded`}
          message={message ?? 'Try again in a moment.'}
          onRetry={onRetry}
        />
      ) : null}
      {state === 'restricted' ? (
        <p role="status">This widget is not available to you.</p>
      ) : null}
      {state === 'empty' ? (
        <EmptyState
          title={`Nothing in ${title} yet`}
          message={
            message ?? 'Add something in the module and it will show here.'
          }
        />
      ) : null}
      {state === 'ready' ? (
        <div>
          {message === null ? null : (
            <p className="mb-3 text-sm" role="status">
              {message}
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {rows.map((row) => (
              <li key={row.id}>
                <p className="font-medium">{row.title}</p>
                {row.snippet === null ? null : (
                  <p className="text-sm text-muted">{row.snippet}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
