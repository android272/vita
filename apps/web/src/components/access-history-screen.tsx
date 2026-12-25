'use client';

import { isAbortError, type AuditEventRecord } from '@vita/core';
import { EmptyState, ErrorState, LoadingState } from '@vita/ui';
import Link from 'next/link';
import { useEffect, useState, type ReactElement } from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { usePageTitle } from '../lib/page-title';
import { FormAlert } from './form-controls';
import { SettingsFrame } from './settings-frame';
import { useSession } from './vita-context';

const HIDE_KEY = 'core.hideAccessHistory';

export function AccessHistoryScreen(): ReactElement {
  usePageTitle('Privacy');
  const { client } = useSession();
  const [hidden, setHidden] = useState(false);
  const [events, setEvents] = useState<AuditEventRecord[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [navMessage, setNavMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory(client, controller.signal, {
      setHidden,
      setEvents,
      setError,
      setLoading,
    });
    return () => {
      controller.abort();
    };
  }, [client]);

  async function toggleHidden(next: boolean): Promise<void> {
    if (pending) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      const saved = await client.setSetting(HIDE_KEY, next);
      setHidden(saved.value === true);
    } catch (caught: unknown) {
      if (isAbortError(caught)) {
        return;
      }
      setError(apiErrorMessage(caught, 'Could not update the hide setting.'));
    } finally {
      setPending(false);
    }
  }

  async function openEvent(event: AuditEventRecord): Promise<void> {
    setNavMessage(null);
    try {
      const descriptor = await client.resolveAuditResource(event.id);
      if (!descriptor.available || descriptor.href === null) {
        setNavMessage(unavailableCopy(descriptor.status));
        return;
      }
      window.location.assign(descriptor.href);
    } catch (caught: unknown) {
      if (isAbortError(caught)) {
        return;
      }
      setNavMessage(
        apiErrorMessage(caught, 'That record is no longer available.'),
      );
    }
  }

  return (
    <SettingsFrame section="privacy">
      <p className="leading-7 text-muted">
        This list shows your own actions and activity on your Personal records.
        Household-wide history stays hidden until that visibility rule is
        decided. Hiding this screen does not disable audit logging.
      </p>
      <label className="flex min-h-12 items-center gap-3">
        <input
          type="checkbox"
          checked={hidden}
          disabled={pending}
          onChange={(event) => {
            void toggleHidden(event.target.checked);
          }}
        />
        <span>Hide access history</span>
      </label>
      <FormAlert message={error} />
      <FormAlert message={navMessage} />
      {hidden ? (
        <p className="leading-7 text-muted">
          Access history is hidden. Recording continues. Uncheck Hide access
          history to show the list again.
        </p>
      ) : null}
      {!hidden && loading ? (
        <LoadingState label="Loading access history" />
      ) : null}
      {!hidden && !loading && events === null ? (
        <ErrorState
          title="Could not load access history"
          message={error ?? 'Could not load access history.'}
          onRetry={() => {
            void loadHistory(client, undefined, {
              setHidden,
              setEvents,
              setError,
              setLoading,
            });
          }}
        />
      ) : null}
      {!hidden && events !== null && events.length === 0 ? (
        <EmptyState
          title="No access history yet"
          message="Creates, changes, downloads, and Sensitive reads will appear here."
        />
      ) : null}
      {!hidden && events !== null && events.length > 0 ? (
        <ul className="flex flex-col gap-3" aria-label="Access history">
          {events.map((event) => (
            <li
              key={event.id}
              className="rounded-lg border border-line bg-surface p-4"
            >
              <p className="font-medium">
                {labelForAction(event.action)} · {event.resourceType}
              </p>
              <p className="mt-1 text-sm text-muted">
                {new Date(event.occurredAt).toLocaleString()} · {event.moduleId}
              </p>
              {event.resourceId === null ? null : (
                <button
                  type="button"
                  className="mt-3 inline-flex min-h-12 items-center text-base underline"
                  onClick={() => {
                    void openEvent(event);
                  }}
                >
                  Open record
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm text-muted">
        Need units instead? <Link href="/settings/units">Open Units</Link>
      </p>
    </SettingsFrame>
  );
}

async function loadHistory(
  client: ReturnType<typeof useSession>['client'],
  signal: AbortSignal | undefined,
  setters: {
    setHidden: (value: boolean) => void;
    setEvents: (value: AuditEventRecord[] | null) => void;
    setError: (value: string | null) => void;
    setLoading: (value: boolean) => void;
  },
): Promise<void> {
  setters.setLoading(true);
  setters.setError(null);
  try {
    const [setting, history] = await Promise.all([
      client.getSetting(HIDE_KEY, signal),
      client.listAuditHistory(signal),
    ]);
    setters.setHidden(setting.value === true || history.hidden);
    setters.setEvents(history.events);
  } catch (caught: unknown) {
    if (isAbortError(caught)) {
      return;
    }
    setters.setError(apiErrorMessage(caught, 'Could not load access history.'));
  } finally {
    setters.setLoading(false);
  }
}

function labelForAction(action: string): string {
  switch (action) {
    case 'CREATED':
      return 'Created';
    case 'UPDATED':
      return 'Updated';
    case 'DELETED':
      return 'Deleted';
    case 'PERMISSION_CHANGED':
      return 'Permission changed';
    case 'MANAGEMENT_CHANGED':
      return 'Management changed';
    case 'ADMIN_ACTION':
      return 'Administrative action';
    case 'DOWNLOADED':
      return 'Downloaded';
    case 'EXPORTED':
      return 'Exported';
    case 'SENSITIVE_READ':
      return 'Sensitive data accessed';
    case 'PERSONAL_READ':
      return 'Personal record accessed';
    case 'PRIVATE_READ':
      return 'Private record accessed';
    default:
      return action;
  }
}

function unavailableCopy(status: string): string {
  if (status === 'deleted') {
    return 'That record has been deleted. The history entry stays, without the deleted content.';
  }
  return 'That record is not available.';
}
