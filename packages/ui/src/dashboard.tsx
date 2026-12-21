import type { ReactElement } from 'react';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { LoadingState } from './loading-state.js';
import { WidgetFrame, type WidgetStatus } from './widget-frame.js';

export interface DashboardWidgetRow {
  id: string;
  title: string;
  snippet: string | null;
}

export interface DashboardWidget {
  title: string;
  description: string;
  state: 'loading' | 'empty' | 'error' | 'restricted' | 'ready';
  message: string | null;
  rows: readonly DashboardWidgetRow[];
  onRetry?: () => void;
}

export interface DashboardProps {
  loading: boolean;
  error: string | null;
  widgets: readonly DashboardWidget[];
  onRetry?: () => void;
}

/**
 * Home dashboard. One widget's error or a disabled dependency does not
 * blank the rest of the canvas.
 */
export function Dashboard({
  loading,
  error,
  widgets,
  onRetry,
}: DashboardProps): ReactElement {
  if (loading && widgets.length === 0) {
    return <LoadingState label="Loading your dashboard" />;
  }
  if (error !== null && widgets.length === 0) {
    return (
      <ErrorState
        title="Could not load the dashboard"
        message={error}
        onRetry={onRetry}
      />
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Home</h1>
        <p className="leading-7 text-muted">
          Widgets from the modules you can use.
        </p>
      </div>
      {error !== null ? (
        <ErrorState
          title="Some widgets could not be listed"
          message={error}
          onRetry={onRetry}
        />
      ) : null}
      {widgets.length === 0 ? (
        <EmptyState
          title="No widgets yet"
          message="When an enabled module offers a widget, it shows up here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {widgets.map((widget) => (
            <WidgetFrame
              key={widget.title}
              title={widget.title}
              status={widgetStatus(widget)}
            >
              <p className="text-sm text-muted">{widget.description}</p>
              {widget.message === null ? null : (
                <p className="mt-3 text-sm" role="status">
                  {widget.message}
                </p>
              )}
              <ul className="mt-3 flex flex-col gap-2">
                {widget.rows.map((row) => (
                  <li key={row.id}>
                    <p className="font-medium">{row.title}</p>
                    {row.snippet === null ? null : (
                      <p className="text-sm text-muted">{row.snippet}</p>
                    )}
                  </li>
                ))}
              </ul>
            </WidgetFrame>
          ))}
        </div>
      )}
    </div>
  );
}

function widgetStatus(widget: DashboardWidget): WidgetStatus {
  if (widget.state === 'loading') {
    return { kind: 'loading', label: `Loading ${widget.title}` };
  }
  if (widget.state === 'empty') {
    return {
      kind: 'empty',
      title: `Nothing in ${widget.title} yet`,
      message:
        widget.message ?? 'Add something in the module and it will show here.',
    };
  }
  if (widget.state === 'error') {
    return {
      kind: 'error',
      title: `${widget.title} could not be loaded`,
      message: widget.message ?? 'Try again in a moment.',
      ...(widget.onRetry === undefined ? {} : { onRetry: widget.onRetry }),
    };
  }
  if (widget.state === 'restricted') {
    return {
      kind: 'restricted',
      title: 'This widget is not available to you.',
      message: 'You cannot view these rows.',
    };
  }
  return { kind: 'ready' };
}
