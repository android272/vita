'use client';

import type { ApiClient, ModuleSummary } from '@vita/core';
import { createContext, useContext } from 'react';

export interface ModulesContextValue {
  modules: readonly ModuleSummary[] | null;
  errorMessage: string | null;
  loading: boolean;
  reload: () => void;
  /** Replaces one module in the list the shell already loaded. */
  applyModule: (module: ModuleSummary) => void;
  /** The shell's API client. Null until the shell can build one. */
  client: ApiClient | null;
}

export const ModulesContext = createContext<ModulesContextValue | null>(null);

export function useModules(): ModulesContextValue {
  const value = useContext(ModulesContext);
  if (value === null) {
    throw new Error('useModules must be used within AppShell.');
  }
  return value;
}
