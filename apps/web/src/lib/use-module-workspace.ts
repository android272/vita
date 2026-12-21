'use client';

import { isAbortError, type WorkspaceStateBody } from '@vita/core';
import { useCallback, useEffect, useState } from 'react';
import { useModules } from '../components/modules-context';
import { apiErrorMessage } from './api-error-message';

export interface ModuleWorkspace {
  phase: 'loading' | 'ready' | 'landing' | 'error';
  state: WorkspaceStateBody | null;
  reason: string | null;
  error: string | null;
  save: (state: WorkspaceStateBody) => Promise<void>;
}

const EMPTY: WorkspaceStateBody = {
  schemaVersion: 1,
  destination: null,
  selectedRecordId: null,
  tabs: [],
  filters: {},
  sort: null,
  scroll: null,
};

interface LoadedWorkspace {
  moduleId: string;
  phase: 'ready' | 'landing' | 'error';
  state: WorkspaceStateBody | null;
  reason: string | null;
  error: string | null;
}

/**
 * Loads workspace state from the server before the screen shows a saved record.
 * Saving goes to the server. This hook does not touch browser storage that
 * survives the tab.
 */
export function useModuleWorkspace(moduleId: string): ModuleWorkspace {
  const { client } = useModules();
  const [loaded, setLoaded] = useState<LoadedWorkspace | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (client === null) {
      return;
    }
    const controller = new AbortController();
    void client
      .readWorkspace(moduleId, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) {
          return;
        }
        if (response.status === 'landing') {
          setLoaded({
            moduleId,
            phase: 'landing',
            state: EMPTY,
            reason: response.reason,
            error: null,
          });
          return;
        }
        setLoaded({
          moduleId,
          phase: 'ready',
          state: response.state,
          reason: null,
          error: null,
        });
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted || isAbortError(caught)) {
          return;
        }
        setLoaded({
          moduleId,
          phase: 'error',
          state: null,
          reason: null,
          error: apiErrorMessage(caught, 'Could not restore this workspace.'),
        });
      });
    return () => {
      controller.abort();
    };
  }, [attempt, client, moduleId]);

  const save = useCallback(
    async (next: WorkspaceStateBody) => {
      if (client === null) {
        throw new Error('API base URL is not configured.');
      }
      try {
        const saved = await client.writeWorkspace(moduleId, next);
        if (saved.status === 'restored') {
          setLoaded({
            moduleId,
            phase: 'ready',
            state: saved.state,
            reason: null,
            error: null,
          });
          return;
        }
        setLoaded({
          moduleId,
          phase: 'landing',
          state: EMPTY,
          reason: saved.reason,
          error: null,
        });
      } catch (caught: unknown) {
        setLoaded({
          moduleId,
          phase: 'error',
          state: null,
          reason: null,
          error: apiErrorMessage(caught, 'Could not save this workspace.'),
        });
        setAttempt((current) => current + 1);
        throw caught;
      }
    },
    [client, moduleId],
  );

  if (client === null) {
    return {
      phase: 'error',
      state: null,
      reason: null,
      error: 'API base URL is not configured.',
      save,
    };
  }
  if (loaded === null || loaded.moduleId !== moduleId) {
    return {
      phase: 'loading',
      state: null,
      reason: null,
      error: null,
      save,
    };
  }
  return {
    phase: loaded.phase,
    state: loaded.state,
    reason: loaded.reason,
    error: loaded.error,
    save,
  };
}
