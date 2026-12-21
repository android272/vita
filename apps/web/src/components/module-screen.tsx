'use client';

import type { ModuleSummary } from '@vita/core';
import { EmptyState, ErrorState, LoadingState } from '@vita/ui';
import { useEffect, type ReactElement } from 'react';
import { usePageTitle } from '../lib/page-title';
import { useModuleWorkspace } from '../lib/use-module-workspace';
import { moduleScreenElement } from '../modules/screen-registry';
import { useModules } from './modules-context';

export interface ModuleScreenProps {
  moduleId: string;
}

export function ModuleScreen({ moduleId }: ModuleScreenProps): ReactElement {
  return (
    <ModuleAvailability moduleId={moduleId}>
      {(module) => {
        const registered = moduleScreenElement(module);
        if (registered !== null) {
          return registered;
        }
        return <GenericModule module={module} />;
      }}
    </ModuleAvailability>
  );
}

/**
 * Shared gate for a module route. Disabled is the household switch.
 * Locked and Hidden are not decided here.
 */
export function ModuleAvailability({
  moduleId,
  children,
}: {
  moduleId: string;
  children: (module: ModuleSummary) => ReactElement;
}): ReactElement {
  const { modules, errorMessage, loading, reload } = useModules();
  const found = findModule(modules, moduleId);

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
        message="An administrator turned this module off for the household. That is not the same as locking it or tucking it away. Turn it on and it will show in the app drawer."
      />
    );
  }
  return children(found);
}

function GenericModule({ module }: { module: ModuleSummary }): ReactElement {
  usePageTitle(module.name);
  const workspace = useModuleWorkspace(module.id);
  const destination = workspace.state?.destination;
  const phase = workspace.phase;
  const save = workspace.save;
  useEffect(() => {
    if (phase !== 'ready' && phase !== 'landing') {
      return;
    }
    if (destination === `/${module.id}`) {
      return;
    }
    void save({
      schemaVersion: 1,
      destination: `/${module.id}`,
      selectedRecordId: null,
      tabs: [],
      filters: {},
      sort: null,
      scroll: null,
    });
  }, [destination, module.id, phase, save]);

  if (workspace.phase === 'loading') {
    return <LoadingState label={`Restoring ${module.name}`} />;
  }
  if (workspace.phase === 'error') {
    return (
      <ErrorState
        title="Could not restore this workspace"
        message={workspace.error ?? 'Try again.'}
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      <h1 className="text-3xl font-semibold tracking-tight">{module.name}</h1>
      <p className="text-lg leading-7">{module.description}</p>
      {workspace.phase === 'landing' ? (
        <p role="status">
          Saved workspace was not restored
          {workspace.reason === null ? '.' : ` (${workspace.reason}).`}
        </p>
      ) : null}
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
