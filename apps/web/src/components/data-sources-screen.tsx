'use client';

import {
  isAbortError,
  type FoodRecord,
  type NutritionDataSourceStatus,
} from '@vita/core';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  SectionHeader,
} from '@vita/ui';
import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { foodSourceLabel } from '../lib/food-source-label';
import { NUTRITION_DATA_CREDITS } from '../lib/nutrition-data-credits';
import { usePageTitle } from '../lib/page-title';
import { SettingsFrame } from './settings-frame';
import { useSession } from './vita-context';

export function DataSourcesScreen(): ReactElement {
  usePageTitle('Data sources and About');
  const { client } = useSession();
  const [statuses, setStatuses] = useState<NutritionDataSourceStatus[] | null>(
    null,
  );
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<FoodRecord[] | null>(null);
  const [searched, setSearched] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const next = await client.getNutritionDataSources(controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        setStatuses(next.sources);
        setStatusError(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }
        setStatusError(
          apiErrorMessage(error, 'Could not load nutrition data sources.'),
        );
      } finally {
        if (!controller.signal.aborted) {
          setStatusLoading(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [client]);

  async function searchCatalog(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const text = query.trim();
    if (text === '') {
      setSearchError('Enter a food name to search the local catalog.');
      setResults(null);
      setSearched(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const page = await client.searchFoods({ q: text, limit: 20 });
      setResults(page.foods);
      setSearched(text);
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setSearchError(
          apiErrorMessage(error, 'Could not search the local catalog.'),
        );
        setResults(null);
        setSearched(null);
      }
    } finally {
      setSearching(false);
    }
  }

  return (
    <SettingsFrame section="data-sources">
      <SectionHeader
        title="Data sources and About"
        description="Credits for nutrition datasets stored on this Vita server. Opening this page reads the local database only."
      />
      {statusLoading ? (
        <LoadingState label="Loading data sources" />
      ) : statusError !== null ? (
        <ErrorState title="Could not load data sources" message={statusError} />
      ) : null}
      <div className="flex flex-col gap-4">
        {NUTRITION_DATA_CREDITS.map((credit) => {
          const status = statuses?.find((row) => row.source === credit.source);
          return (
            <Card key={credit.source} title={credit.name}>
              <dl className="flex flex-col gap-3 text-base">
                <div>
                  <dt className="text-sm text-muted">Dataset</dt>
                  <dd>
                    <a
                      href={credit.datasetUrl}
                      className="inline-flex min-h-11 items-center underline"
                      rel="noreferrer"
                    >
                      {credit.datasetUrl}
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">License</dt>
                  <dd className="flex flex-col gap-1">
                    <a
                      href={credit.licenseUrl}
                      className="inline-flex min-h-11 items-center underline"
                      rel="noreferrer"
                    >
                      {credit.licenseName}
                    </a>
                    {credit.extraLicenseName !== undefined &&
                    credit.extraLicenseUrl !== undefined ? (
                      <a
                        href={credit.extraLicenseUrl}
                        className="inline-flex min-h-11 items-center underline"
                        rel="noreferrer"
                      >
                        {credit.extraLicenseName}
                      </a>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">Credit</dt>
                  <dd>{credit.credit}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">Catalog</dt>
                  <dd>{catalogStatusText(status, statusLoading)}</dd>
                </div>
              </dl>
              <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-base leading-7">
                {credit.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
      <section className="flex flex-col gap-4" aria-label="Look up a food">
        <SectionHeader
          title="Look up a food"
          description="Search the local catalog, including Open Food Facts products, and open one food’s details."
        />
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            void searchCatalog(event);
          }}
        >
          <div className="min-w-0 flex-1">
            <Input
              id="catalog-food-search"
              label="Search foods"
              value={query}
              onChange={setQuery}
              maxLength={200}
            />
          </div>
          <Button type="submit" disabled={searching}>
            {searching ? 'Searching' : 'Search'}
          </Button>
        </form>
        {searchError === null ? null : (
          <p role="alert" className="text-danger">
            {searchError}
          </p>
        )}
        {results === null ? null : results.length === 0 ? (
          <EmptyState
            title="No foods found"
            message={`No catalog foods matched “${searched ?? query.trim()}”.`}
          />
        ) : (
          <ul
            className="flex flex-col gap-2"
            aria-label="Catalog search results"
          >
            {results.map((food) => (
              <li key={food.id}>
                <Link
                  href={`/foods/${food.id}`}
                  className="flex min-h-11 flex-col justify-center rounded-lg border border-line bg-surface px-4 py-3 no-underline"
                >
                  <span className="font-medium text-foreground">
                    {food.name}
                  </span>
                  <span className="text-sm text-muted">
                    {food.brand === null
                      ? foodSourceLabel(food.source)
                      : `${food.brand} · ${foodSourceLabel(food.source)}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SettingsFrame>
  );
}

function catalogStatusText(
  status: NutritionDataSourceStatus | undefined,
  loading: boolean,
): string {
  if (loading) {
    return 'Checking the local catalog…';
  }
  if (status === undefined || !status.imported) {
    return 'Not imported';
  }
  const foods = status.foodCount === 1 ? '1 food' : `${status.foodCount} foods`;
  if (status.datasetVersion === null) {
    return foods;
  }
  return `${foods}. Latest dataset: ${status.datasetVersion}`;
}
