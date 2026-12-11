'use client';

import type { ModuleSummary } from '@vita/core';
import { createContext, useContext } from 'react';

export interface ModulesContextValue {
  modules: readonly ModuleSummary[] | null;
  errorMessage: string | null;
  loading: boolean;
  reload: () => void;
}

export const ModulesContext = createContext<ModulesContextValue | null>(null);

export function useModules(): ModulesContextValue {
  const value = useContext(ModulesContext);
  if (value === null) {
    throw new Error('useModules must be used within AppShell.');
  }
  return value;
}
