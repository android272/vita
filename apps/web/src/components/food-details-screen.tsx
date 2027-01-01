'use client';

import { ApiClientError, isAbortError, type FoodRecord } from '@vita/core';
import { ErrorState, LoadingState, PageHeader } from '@vita/ui';
import Link from 'next/link';
import { useEffect, useState, type ReactElement } from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { foodSourceLabel } from '../lib/food-source-label';
import { usePageTitle } from '../lib/page-title';
import { useSession } from './vita-context';

const FOOD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function FoodDetailsScreen({
  foodId,
}: {
  foodId: string;
}): ReactElement {
  const { client } = useSession();
  const validId = FOOD_ID.test(foodId);
  const [food, setFood] = useState<FoodRecord | null>(null);
  const [loading, setLoading] = useState(validId);
  const [missing, setMissing] = useState(!validId);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  usePageTitle(food?.name ?? 'Food');

  useEffect(() => {
    if (!validId) {
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const next = await client.getFood(foodId, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        setFood(next);
        setMissing(false);
        setErrorMessage(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }
        setFood(null);
        if (error instanceof ApiClientError && error.status === 404) {
          setMissing(true);
          setErrorMessage(null);
        } else {
          setMissing(false);
          setErrorMessage(apiErrorMessage(error, 'Could not load this food.'));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [client, foodId, validId]);

  if (!validId || missing) {
    return (
      <ErrorState
        title="Food was not found"
        message="This food is not in the catalog you can read."
      />
    );
  }
  if (loading) {
    return <LoadingState label="Loading food" />;
  }
  if (food === null) {
    return (
      <ErrorState
        title="Could not load this food"
        message={errorMessage ?? 'Could not load this food.'}
      />
    );
  }

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title={food.name} />
      <p>
        <Link
          href="/settings/data-sources"
          className="inline-flex min-h-11 items-center underline"
        >
          Data sources and About
        </Link>
      </p>
      <dl className="flex flex-col gap-3">
        <div>
          <dt className="text-sm text-muted">Brand</dt>
          <dd>{food.brand ?? 'None'}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Data source</dt>
          <dd>
            {foodSourceLabel(food.source)}.{' '}
            <Link href="/settings/data-sources" className="underline">
              Data sources and About
            </Link>
          </dd>
        </div>
      </dl>
      <section aria-labelledby="food-nutrients" className="flex flex-col gap-3">
        <h2 id="food-nutrients" className="text-lg font-semibold">
          Nutrients per 100 g
        </h2>
        {food.nutrients.length === 0 ? (
          <p className="text-muted">No nutrients are stored for this food.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {food.nutrients.map((nutrient) => (
              <li
                key={nutrient.id}
                className="flex min-h-11 items-center justify-between gap-4 border-b border-line py-2"
              >
                <span>{nutrient.name}</span>
                <span>
                  {nutrient.amountPer100g} {nutrient.unit}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="food-portions" className="flex flex-col gap-3">
        <h2 id="food-portions" className="text-lg font-semibold">
          Portions
        </h2>
        {food.portions.length === 0 ? (
          <p className="text-muted">No portions are stored for this food.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {food.portions.map((portion) => (
              <li
                key={portion.id}
                className="flex min-h-11 items-center justify-between gap-4 border-b border-line py-2"
              >
                <span>{portion.description}</span>
                <span>{portion.gramWeight} g</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
