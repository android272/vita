'use client';

import { isAbortError, type ModuleSummary } from '@vita/core';
import { ErrorState, LoadingState } from '@vita/ui';
import { useState, type ReactElement } from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { usePageTitle } from '../lib/page-title';
import { FormAlert } from './form-controls';
import { useModules } from './modules-context';
import { useSession } from './vita-context';

export function SettingsScreen(): ReactElement {
  usePageTitle('Settings');
  const { client } = useSession();
  const { modules, loading, errorMessage, reload, applyModule } = useModules();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function toggle(
    module: ModuleSummary,
    enabled: boolean,
  ): Promise<void> {
    if (pendingId !== null) {
      return;
    }
    setPendingId(module.id);
    setActionError(null);
    try {
      const updated = await client.setModuleEnabled(module.id, enabled);
      applyModule(updated);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setActionError(
        apiErrorMessage(error, `Could not update ${module.name}.`),
      );
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="leading-7 text-muted">
          Instance settings for this Vita server.
        </p>
      </div>
      <div
        role="tablist"
        aria-label="Settings"
        className="flex border-b border-line"
      >
        <button
          type="button"
          role="tab"
          id="settings-tab-modules"
          aria-selected="true"
          aria-controls="settings-modules"
          className="min-h-12 border-b-2 border-foreground px-4 font-semibold"
        >
          Modules
        </button>
      </div>
      <div
        role="tabpanel"
        id="settings-modules"
        aria-labelledby="settings-tab-modules"
        className="flex flex-col gap-4"
      >
        <p className="leading-7 text-muted">
          Turn a module on or off for the whole household. A module that is off
          leaves the app drawer, the switcher, search, and widgets. That is
          Disabled. It is not Locked and it is not Hidden.
        </p>
        <FormAlert message={actionError} />
        {modules === null && loading ? (
          <LoadingState label="Loading modules" />
        ) : null}
        {modules === null && !loading ? (
          <ErrorState
            title="Could not load modules"
            message={errorMessage ?? 'Could not load modules.'}
            onRetry={reload}
          />
        ) : null}
        {modules === null ? null : (
          <ul className="flex flex-col gap-3" aria-label="Modules">
            {modules.map((module) => {
              const switchId = `module-${module.id}-enabled`;
              const descriptionId = `module-${module.id}-description`;
              const pending = pendingId === module.id;
              return (
                <li
                  key={module.id}
                  className="rounded-lg border border-line bg-surface p-4"
                  aria-busy={pending}
                >
                  <div className="flex items-center justify-between gap-4">
                    <label htmlFor={switchId} className="text-base font-medium">
                      {module.name}
                    </label>
                    <input
                      id={switchId}
                      type="checkbox"
                      role="switch"
                      checked={module.enabled}
                      disabled={pending}
                      aria-describedby={descriptionId}
                      onChange={(event) => {
                        void toggle(module, event.target.checked);
                      }}
                    />
                  </div>
                  <p
                    id={descriptionId}
                    className="mt-1 text-sm leading-5 text-muted"
                  >
                    {module.description}
                  </p>
                  <p className="mt-2 text-sm">
                    {module.enabled ? 'Enabled' : 'Disabled'}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
