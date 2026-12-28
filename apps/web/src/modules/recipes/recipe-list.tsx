'use client';

import {
  isAbortError,
  type ModuleSummary,
  type RecipeResponse,
  type RecipeSearchInput,
} from '@vita/core';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  LoadingState,
  PageHeader,
} from '@vita/ui';
import { BookOpen, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import {
  emptyFilters,
  filtersFromWorkspace,
  formatDuration,
  formatServings,
  maxTotalMinutes,
  totalMinutes,
  type RecipeListFilters,
} from './recipe-display';

interface RecipePage {
  key: string;
  recipes?: RecipeResponse[];
  error?: string;
}

export function RecipesScreen({
  module,
}: {
  module: ModuleSummary;
}): ReactElement {
  usePageTitle(module.name);
  const { client } = useModules();
  const workspace = useModuleWorkspace(module.id);
  const [draft, setDraft] = useState<RecipeListFilters>(emptyFilters);
  const [applied, setApplied] = useState<RecipeListFilters | null>(null);
  const [timeError, setTimeError] = useState<string | undefined>(undefined);
  const [page, setPage] = useState<RecipePage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const workspaceReady =
    workspace.phase === 'ready' || workspace.phase === 'landing';

  if (applied === null && workspaceReady) {
    const restored = normalizeFilters(
      filtersFromWorkspace(workspace.state?.filters ?? {}),
    );
    setDraft(restored);
    setApplied(restored);
  }

  const requestKey =
    applied === null ? null : `${JSON.stringify(applied)}:${attempt}`;

  useEffect(() => {
    if (applied === null || client === null || requestKey === null) {
      return;
    }
    const controller = new AbortController();
    const key = requestKey;
    void client.searchRecipes(searchInput(applied), controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) {
          setPage({ key, recipes: loaded.recipes });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setPage({
          key,
          error: apiErrorMessage(error, 'Could not load recipes.'),
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [applied, attempt, client, requestKey]);

  const current = page !== null && page.key === requestKey ? page : null;

  if (applied === null && workspace.phase === 'loading') {
    return <LoadingState label="Restoring Recipes" />;
  }
  if (applied === null && workspace.phase === 'error') {
    return (
      <ErrorState
        title="Could not restore Recipes"
        message={workspace.error ?? 'Try again.'}
      />
    );
  }

  function updateDraft(patch: Partial<RecipeListFilters>): void {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function search(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    let parsed: number | undefined;
    try {
      parsed = maxTotalMinutes(draft.maxTotalMinutes);
    } catch (error: unknown) {
      setTimeError(
        error instanceof Error
          ? error.message
          : 'Max total time must be a whole number of minutes.',
      );
      return;
    }
    setTimeError(undefined);
    const next: RecipeListFilters = {
      q: draft.q.trim(),
      tag: draft.tag.trim(),
      maxTotalMinutes: parsed === undefined ? '' : String(parsed),
    };
    setDraft(next);
    setApplied(next);
    setAttempt((current) => current + 1);
    if (workspace.phase === 'ready' || workspace.phase === 'landing') {
      void workspace
        .save({
          schemaVersion: 1,
          destination: '/recipes',
          selectedRecordId: null,
          tabs: [],
          filters: {
            q: next.q,
            tag: next.tag,
            maxTotalMinutes: next.maxTotalMinutes,
          },
          sort: null,
          scroll: workspace.state?.scroll ?? null,
        })
        .catch(() => undefined);
    }
  }

  const filtering = filtersAreSet(applied ?? emptyFilters());

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        title={module.name}
        description={module.description}
        actions={
          <Link
            href="/recipes/new"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-base font-medium text-background no-underline"
          >
            <Icon icon={Plus} size={20} />
            New recipe
          </Link>
        }
      />
      <form
        aria-label="Recipe search"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        onSubmit={search}
      >
        <Input
          id="recipe-search"
          label="Search"
          type="search"
          value={draft.q}
          onChange={(value) => {
            updateDraft({ q: value });
          }}
        />
        <Input
          id="recipe-tag"
          label="Tag"
          value={draft.tag}
          onChange={(value) => {
            updateDraft({ tag: value });
          }}
        />
        <Input
          id="recipe-max-time"
          label="Max total time"
          description="Whole minutes. Prep and cook are added together."
          error={timeError}
          value={draft.maxTotalMinutes}
          onChange={(value) => {
            updateDraft({ maxTotalMinutes: value });
            setTimeError(undefined);
          }}
        />
        <div className="flex items-end">
          <Button type="submit" className="w-full sm:w-auto">
            Search recipes
          </Button>
        </div>
      </form>
      <section aria-label="Recipe results" aria-busy={current === null}>
        {current === null ? <LoadingState label="Loading recipes" /> : null}
        {current?.error !== undefined ? (
          <ErrorState
            title="Could not load recipes"
            message={current.error}
            onRetry={() => {
              setAttempt((value) => value + 1);
            }}
          />
        ) : null}
        {current?.recipes !== undefined && current.recipes.length === 0 ? (
          <EmptyState
            title={filtering ? 'No matching recipes' : 'No recipes yet'}
            message={
              filtering
                ? 'Nothing matches this search, tag, or time. Clear a filter and search again.'
                : 'Recipes you save will show up here with a photo, time, and tags.'
            }
          />
        ) : null}
        {current?.recipes !== undefined && current.recipes.length > 0 ? (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {current.recipes.map((recipe) => (
              <li key={recipe.id}>
                <RecipeCard recipe={recipe} />
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function RecipeCard({ recipe }: { recipe: RecipeResponse }): ReactElement {
  const minutes = totalMinutes(
    recipe.prepMinutes,
    recipe.cookMinutes,
    recipe.extraTimes,
  );
  const photo = recipe.photo?.thumbnailUrl ?? null;
  return (
    <Link
      href={`/recipes/${recipe.id}`}
      className="flex h-full min-h-[44px] flex-col overflow-hidden rounded-lg border border-line bg-surface text-foreground no-underline"
    >
      <div className="aspect-[4/3] bg-background">
        {photo === null ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
            <Icon icon={BookOpen} size={24} />
            <p>No photo</p>
          </div>
        ) : (
          // The session cookie authorizes this API file route. next/image would not send it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" className="h-full w-full object-cover" />
        )}
      </div>
      <div className="flex flex-col gap-2 p-4">
        <h2 className="text-xl font-semibold">{recipe.title}</h2>
        <p className="text-muted">
          {minutes === null ? 'Time not set' : formatDuration(minutes)}
          {' · '}
          {formatServings(recipe.servings)}
        </p>
        {recipe.tags.length === 0 ? null : (
          <ul
            aria-label={`Tags for ${recipe.title}`}
            className="flex flex-wrap gap-2"
          >
            {recipe.tags.map((tag) => (
              <li
                key={tag}
                className="rounded-lg border border-line px-2 py-1 text-sm"
              >
                {tag}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Link>
  );
}

function normalizeFilters(filters: RecipeListFilters): RecipeListFilters {
  let minutes = '';
  try {
    const parsed = maxTotalMinutes(filters.maxTotalMinutes);
    minutes = parsed === undefined ? '' : String(parsed);
  } catch {
    minutes = '';
  }
  return {
    q: filters.q.trim(),
    tag: filters.tag.trim(),
    maxTotalMinutes: minutes,
  };
}

function searchInput(filters: RecipeListFilters): RecipeSearchInput {
  const input: RecipeSearchInput = {};
  if (filters.q !== '') {
    input.q = filters.q;
  }
  if (filters.tag !== '') {
    input.tag = filters.tag;
  }
  const minutes = maxTotalMinutes(filters.maxTotalMinutes);
  if (minutes !== undefined) {
    input.maxTotalMinutes = minutes;
  }
  return input;
}

function filtersAreSet(filters: RecipeListFilters): boolean {
  return (
    filters.q !== '' || filters.tag !== '' || filters.maxTotalMinutes !== ''
  );
}
