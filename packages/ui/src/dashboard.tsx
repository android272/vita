import type { ReactElement } from 'react';
import { EmptyState } from './empty-state.js';
import { ErrorState } from './error-state.js';
import { LoadingState } from './loading-state.js';
import { WidgetFrame, type WidgetFrameProps } from './widget-frame.js';

export interface DashboardProps {
  loading: boolean;
  error: string | null;
  widgets: readonly WidgetFrameProps[];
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
            <WidgetFrame key={widget.title} {...widget} />
          ))}
        </div>
      )}
    </div>
  );
}
