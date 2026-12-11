'use client';

import type { ModuleSummary } from '@vita/core';
import { EmptyState, ErrorState, LoadingState } from '@vita/ui';
import { useEffect, type ReactElement } from 'react';
import { useModules } from './modules-context';

export interface ModuleScreenProps {
  moduleId: string;
}

export function ModuleScreen({ moduleId }: ModuleScreenProps): ReactElement {
  const { modules, errorMessage, loading, reload } = useModules();
  const found = findModule(modules, moduleId);
  const title = found?.enabled === true ? found.name : null;

  useEffect(() => {
    if (title === null) {
      return;
    }
    const previous = document.title;
    document.title = `${title} · Vita`;
    return () => {
      document.title = previous;
    };
  }, [title]);

  if (modules === null && loading) {
    return <LoadingState label="Loading module" />;
  }
  if (modules === null) {
    return (
      <ErrorState
        title="Could not load modules"
        message={errorMessage ?? 'Could not load modules.'}
        onRetry={reload}
      />
    );
  }
  if (found === null) {
    return (
      <EmptyState
        title="Module not found"
        message={`No registered module has the id "${moduleId}".`}
      />
    );
  }
  if (!found.enabled) {
    return (
      <EmptyState
        title={`${found.name} is turned off`}
        message="Turn it on for this household and it will show in the navigation."
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      <h1 className="text-3xl font-semibold tracking-tight">{found.name}</h1>
      <p className="text-lg leading-7">{found.description}</p>
    </div>
  );
}

function findModule(
  modules: readonly ModuleSummary[] | null,
  moduleId: string,
): ModuleSummary | null {
  if (modules === null) {
    return null;
  }
  return modules.find((module) => module.id === moduleId) ?? null;
}
