'use client';

import { isAbortError, type WidgetSummary } from '@vita/core';
import { Dashboard, type WidgetFrameProps } from '@vita/ui';
import { useEffect, useState, type ReactElement } from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { useModules } from './modules-context';

/**
 * Home is a dashboard of widgets from the registry.
 * Each widget loads on its own so one failure does not blank the page.
 */
export function HomeDashboard(): ReactElement {
  const { client } = useModules();
  const [widgets, setWidgets] = useState<WidgetFrameProps[]>([]);
  const [loading, setLoading] = useState(client !== null);
  const [error, setError] = useState<string | null>(
    client === null ? 'API base URL is not configured.' : null,
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (client === null) {
      return;
    }
    const controller = new AbortController();
    void load(client, controller.signal, setWidgets, setError, setLoading);
    return () => {
      controller.abort();
    };
  }, [attempt, client]);

  return (
    <Dashboard
      loading={loading}
      error={error}
      widgets={widgets}
      onRetry={() => {
        setLoading(true);
        setError(null);
        setAttempt((current) => current + 1);
      }}
    />
  );
}

async function load(
  client: NonNullable<ReturnType<typeof useModules>['client']>,
  signal: AbortSignal,
  setWidgets: (widgets: WidgetFrameProps[]) => void,
  setError: (error: string | null) => void,
  setLoading: (loading: boolean) => void,
): Promise<void> {
  try {
    const listed = await client.listWidgets(signal);
    if (signal.aborted) {
      return;
    }
    const frames = await Promise.all(
      listed.map((widget) => loadOne(client, widget, signal)),
    );
    if (signal.aborted) {
      return;
    }
    setWidgets(frames);
    setError(null);
  } catch (caught: unknown) {
    if (signal.aborted || isAbortError(caught)) {
      return;
    }
    setError(apiErrorMessage(caught, 'Could not load widgets.'));
    setWidgets([]);
  } finally {
    if (!signal.aborted) {
      setLoading(false);
    }
  }
}

function flatConfig(config: WidgetSummary['defaultConfig']): {
  [key: string]: string | number | boolean | null;
} {
  const flat: { [key: string]: string | number | boolean | null } = {};
  for (const [key, value] of Object.entries(config)) {
    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      flat[key] = value;
    }
  }
  return flat;
}

async function loadOne(
  client: NonNullable<ReturnType<typeof useModules>['client']>,
  widget: WidgetSummary,
  signal: AbortSignal,
): Promise<WidgetFrameProps> {
  try {
    const data = await client.loadWidgetData(
      widget.id,
      {
        config: flatConfig(widget.defaultConfig),
        configVersion: widget.configVersion,
      },
      signal,
    );
    return {
      title: widget.title,
      description: widget.description,
      state: data.state,
      message: data.message,
      rows: data.rows,
    };
  } catch (caught: unknown) {
    if (isAbortError(caught)) {
      throw caught;
    }
    return {
      title: widget.title,
      description: widget.description,
      state: 'error',
      message: apiErrorMessage(caught, 'This widget could not be loaded.'),
      rows: [],
    };
  }
}
