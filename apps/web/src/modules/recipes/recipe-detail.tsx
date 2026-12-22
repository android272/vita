'use client';

import {
  isAbortError,
  type ModuleSummary,
  type ModuleUnitSystemDetail,
  type RecipeNutritionResponse,
  type RecipeResponse,
} from '@vita/core';
import {
  ErrorState,
  Icon,
  IconButton,
  Input,
  LoadingState,
  PageHeader,
  SectionHeader,
  Select,
} from '@vita/ui';
import { BookOpen, CircleAlert, Minus, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactElement } from 'react';
import { ModuleAvailability } from '../../components/module-screen';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import {
  formatDuration,
  formatServings,
  httpUrl,
  partialNutritionLines,
  presentIngredients,
  scaleIngredientQuantities,
  shownNutrients,
  stepServings,
  totalMinutes,
  type UnitDisplayChoice,
} from './recipe-display';
import { RecipeDeleteControl } from './recipe-delete';

export function RecipeDetailScreen({
  recipeId,
}: {
  recipeId: string;
}): ReactElement {
  return (
    <ModuleAvailability moduleId="recipes">
      {(module) => <RecipeDetail module={module} recipeId={recipeId} />}
    </ModuleAvailability>
  );
}

function RecipeDetail({
  module,
  recipeId,
}: {
  module: ModuleSummary;
  recipeId: string;
}): ReactElement {
  const { client } = useModules();
  const workspace = useModuleWorkspace(module.id);
  const { phase, state, save } = workspace;
  const [attempt, setAttempt] = useState(0);
  const [nutritionAttempt, setNutritionAttempt] = useState(0);
  const [settingsAttempt, setSettingsAttempt] = useState(0);
  const [recipeLoad, setRecipeLoad] = useState<Loaded<RecipeResponse> | null>(
    null,
  );
  const [nutritionLoad, setNutritionLoad] =
    useState<Loaded<RecipeNutritionResponse> | null>(null);
  const [settingsLoad, setSettingsLoad] =
    useState<Loaded<ModuleUnitSystemDetail> | null>(null);
  const recipeKey = `${recipeId}:${attempt}`;
  const nutritionKey = `${recipeId}:${nutritionAttempt}`;
  const settingsKey = String(settingsAttempt);
  const recipe =
    recipeLoad?.key === recipeKey ? (recipeLoad.value ?? null) : null;
  const recipeError =
    recipeLoad?.key === recipeKey ? (recipeLoad.error ?? null) : null;

  usePageTitle(recipe?.title ?? module.name);

  useEffect(() => {
    if (client === null) {
      return;
    }
    const controller = new AbortController();
    const key = recipeKey;
    void client.getRecipe(recipeId, controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) {
          setRecipeLoad({ key, value: loaded });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setRecipeLoad({
          key,
          error: apiErrorMessage(error, 'Could not load this recipe.'),
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [client, recipeId, recipeKey]);

  useEffect(() => {
    if (client === null) {
      return;
    }
    const controller = new AbortController();
    const key = nutritionKey;
    void client.getRecipeNutrition(recipeId, undefined, controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) {
          setNutritionLoad({ key, value: loaded });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setNutritionLoad({
          key,
          error: apiErrorMessage(
            error,
            'Could not load nutrition for this recipe.',
          ),
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [client, nutritionKey, recipeId]);

  useEffect(() => {
    if (client === null) {
      return;
    }
    const controller = new AbortController();
    const key = settingsKey;
    void client.getModuleUnitSystem('recipes', controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) {
          setSettingsLoad({ key, value: loaded });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setSettingsLoad({
          key,
          error: apiErrorMessage(error, 'Could not load unit settings.'),
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [client, settingsKey]);

  useEffect(() => {
    if (recipe === null) {
      return;
    }
    if (phase !== 'ready' && phase !== 'landing') {
      return;
    }
    const destination = `/recipes/${recipe.id}`;
    if (
      state?.destination === destination &&
      state.selectedRecordId === recipe.id
    ) {
      return;
    }
    void save({
      schemaVersion: 1,
      destination,
      selectedRecordId: recipe.id,
      tabs: [],
      filters: state?.filters ?? {},
      sort: null,
      scroll: state?.scroll ?? null,
    }).catch(() => undefined);
  }, [phase, recipe, save, state]);

  if (client === null) {
    return (
      <ErrorState
        title="Could not load this recipe"
        message="API base URL is not configured."
      />
    );
  }
  if (recipe === null && recipeError === null) {
    return <LoadingState label="Loading recipe" />;
  }
  if (recipe === null) {
    return (
      <ErrorState
        title="Could not load this recipe"
        message={recipeError ?? 'Could not load this recipe.'}
        onRetry={() => {
          setAttempt((current) => current + 1);
        }}
      />
    );
  }

  const nutrition =
    nutritionLoad?.key === nutritionKey ? (nutritionLoad.value ?? null) : null;
  const nutritionError =
    nutritionLoad?.key === nutritionKey ? (nutritionLoad.error ?? null) : null;
  const settings =
    settingsLoad?.key === settingsKey ? (settingsLoad.value ?? null) : null;
  const settingsError =
    settingsLoad?.key === settingsKey ? (settingsLoad.error ?? null) : null;

  return (
    <RecipeBody
      key={recipe.id}
      recipe={recipe}
      nutrition={nutrition}
      nutritionError={nutritionError}
      settings={settings}
      settingsError={settingsError}
      onRetryNutrition={() => {
        setNutritionAttempt((current) => current + 1);
      }}
      onRetrySettings={() => {
        setSettingsAttempt((current) => current + 1);
      }}
    />
  );
}

interface Loaded<T> {
  key: string;
  value?: T;
  error?: string;
}

function RecipeBody({
  recipe,
  nutrition,
  nutritionError,
  settings,
  settingsError,
  onRetryNutrition,
  onRetrySettings,
}: {
  recipe: RecipeResponse;
  nutrition: RecipeNutritionResponse | null;
  nutritionError: string | null;
  settings: ModuleUnitSystemDetail | null;
  settingsError: string | null;
  onRetryNutrition: () => void;
  onRetrySettings: () => void;
}): ReactElement {
  const [servingsText, setServingsText] = useState(recipe.servings);
  const [acceptedServings, setAcceptedServings] = useState(recipe.servings);
  const [servingsError, setServingsError] = useState<string | undefined>(
    undefined,
  );
  const [unitChoice, setUnitChoice] = useState<UnitDisplayChoice>('resolved');

  const scaled = scaleIngredientQuantities(recipe, acceptedServings);

  const ingredients = presentIngredients(
    recipe.ingredients,
    scaled.quantities,
    unitChoice,
    recipe.unitSystem,
    settings,
  );
  const steps = [...recipe.steps].sort(
    (left, right) => left.position - right.position,
  );
  const source = recipe.sourceUrl === null ? null : httpUrl(recipe.sourceUrl);
  const minutes = totalMinutes(recipe.prepMinutes, recipe.cookMinutes);
  const nutrients =
    nutrition === null ? [] : shownNutrients(nutrition, scaled.factor);
  const partial = nutrition === null ? [] : partialNutritionLines(nutrition);

  function applyServings(next: string): void {
    try {
      const result = scaleIngredientQuantities(recipe, next);
      setServingsText(result.toServings);
      setAcceptedServings(result.toServings);
      setServingsError(undefined);
    } catch (error: unknown) {
      setServingsText(next);
      setServingsError(servingsFailure(error));
    }
  }

  function changeServings(delta: 1 | -1): void {
    try {
      applyServings(stepServings(acceptedServings, delta));
    } catch (error: unknown) {
      setServingsError(servingsFailure(error));
    }
  }

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title={recipe.title}
        actions={
          <>
            <Link
              href={`/recipes/${recipe.id}/edit`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 text-base font-medium text-foreground no-underline"
            >
              <Icon icon={Pencil} size={20} />
              Edit
            </Link>
            <RecipeDeleteControl
              recipeId={recipe.id}
              recipeTitle={recipe.title}
            />
            <Link
              href="/recipes"
              className="inline-flex min-h-[44px] items-center text-foreground underline"
            >
              All recipes
            </Link>
          </>
        }
      />
      <RecipePhoto recipe={recipe} />
      {recipe.description === null ? null : (
        <p className="max-w-2xl leading-7">{recipe.description}</p>
      )}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TimeItem label="Prep" minutes={recipe.prepMinutes} />
        <TimeItem label="Cook" minutes={recipe.cookMinutes} />
        <TimeItem label="Total" minutes={minutes} />
      </dl>
      {recipe.tags.length === 0 ? null : (
        <ul aria-label="Tags" className="flex flex-wrap gap-2">
          {recipe.tags.map((tag) => (
            <li key={tag} className="rounded-lg border border-line px-2 py-1">
              {tag}
            </li>
          ))}
        </ul>
      )}
      {recipe.sourceUrl === null ? null : (
        <p>
          {source === null ? (
            <>Source: {recipe.sourceUrl}</>
          ) : (
            <a
              href={source}
              className="inline-flex min-h-[44px] items-center underline"
              rel="noreferrer"
            >
              Source
            </a>
          )}
        </p>
      )}

      <section aria-label="Servings and units" className="flex flex-col gap-4">
        <SectionHeader
          title="Servings"
          description={`Amounts are scaled from ${formatServings(recipe.servings)}.`}
        />
        <div className="flex flex-wrap items-end gap-2">
          <IconButton
            label="Decrease servings"
            icon={Minus}
            onClick={() => {
              changeServings(-1);
            }}
          />
          <div className="min-w-40 flex-1">
            <Input
              id="recipe-servings"
              label="Servings"
              value={servingsText}
              error={servingsError}
              onChange={(value) => {
                applyServings(value);
              }}
            />
          </div>
          <IconButton
            label="Increase servings"
            icon={Plus}
            onClick={() => {
              changeServings(1);
            }}
          />
        </div>
        <p role="status">
          Showing amounts for {formatServings(scaled.toServings)}.
        </p>
        <Select
          id="recipe-unit-system"
          label="Unit system"
          value={unitChoice}
          description="Household follows the recipe, then the recipes module, then the instance. Imperial and Metric convert every amount that can convert."
          error={settingsError ?? undefined}
          options={[
            { value: 'resolved', label: 'Household' },
            { value: 'IMPERIAL', label: 'Imperial' },
            { value: 'METRIC', label: 'Metric' },
          ]}
          onChange={(value) => {
            if (isUnitChoice(value)) {
              setUnitChoice(value);
            }
          }}
        />
        {settingsError === null ? null : (
          <button
            type="button"
            className="inline-flex min-h-[44px] items-center self-start underline"
            onClick={onRetrySettings}
          >
            Try unit settings again
          </button>
        )}
      </section>

      <section aria-label="Ingredients" className="flex flex-col gap-3">
        <SectionHeader title="Ingredients" />
        {ingredients.length === 0 ? (
          <p role="status" className="text-muted">
            This recipe has no ingredients yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {ingredients.map((ingredient) => (
              <li key={ingredient.id} className="flex flex-col gap-1">
                <p>
                  <span className="font-medium">{ingredient.quantityText}</span>{' '}
                  {ingredient.name}
                </p>
                {ingredient.note === null ? null : (
                  <p className="text-sm text-muted">{ingredient.note}</p>
                )}
                {ingredient.keptAsEntered ? (
                  <p className="text-sm text-muted">Shown as entered.</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Preparation" className="flex flex-col gap-3">
        <SectionHeader title="Preparation" />
        {steps.length === 0 ? (
          <p role="status" className="text-muted">
            This recipe has no steps yet.
          </p>
        ) : (
          <ol className="flex list-decimal flex-col gap-3 pl-5">
            {steps.map((step) => (
              <li key={step.id} className="leading-7">
                {step.text}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label="Nutrition" className="flex flex-col gap-3">
        <SectionHeader
          title="Nutrition"
          description="Totals follow the servings you chose. Each serving stays the same, because the amounts and the number of servings change together."
        />
        {nutrition === null && nutritionError === null ? (
          <LoadingState label="Loading nutrition" />
        ) : null}
        {nutritionError === null ? null : (
          <ErrorState
            title="Could not load nutrition"
            message={nutritionError}
            onRetry={onRetryNutrition}
          />
        )}
        {nutrition === null ? null : (
          <>
            {nutrition.status === 'partial' ? (
              <div role="note" aria-label="Partial nutrition">
                <p className="flex items-start gap-2 font-medium text-foreground">
                  <Icon
                    icon={CircleAlert}
                    size={20}
                    className="mt-0.5 shrink-0 text-warning"
                  />
                  <span>
                    Nutrition is partial. These ingredients or nutrients could
                    not be calculated.
                  </span>
                </p>
                <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
                  {partial.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {nutrients.length === 0 ? (
              <p role="status" className="text-muted">
                No nutrient totals were calculated.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {nutrients.map((nutrient) => (
                  <li
                    key={nutrient.code}
                    className="rounded-lg border border-line bg-surface p-3"
                  >
                    <p className="font-medium">{nutrient.name}</p>
                    <p>
                      Total{' '}
                      {nutrient.total === null
                        ? 'unavailable'
                        : `${nutrient.total} ${nutrient.unit}`}
                    </p>
                    <p>
                      Per serving{' '}
                      {nutrient.perServing === null
                        ? 'unavailable'
                        : `${nutrient.perServing} ${nutrient.unit}`}
                    </p>
                    {nutrient.partial ? (
                      <p className="text-sm text-muted">
                        Partial. Some ingredients were left out of this
                        nutrient.
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </article>
  );
}

function RecipePhoto({ recipe }: { recipe: RecipeResponse }): ReactElement {
  const [failed, setFailed] = useState(false);
  const src = recipe.photo?.contentUrl ?? null;
  if (src === null || failed) {
    return (
      <div className="flex aspect-[4/3] max-h-80 flex-col items-center justify-center gap-2 rounded-lg border border-line bg-background text-muted">
        <Icon icon={BookOpen} size={24} />
        <p>No photo</p>
      </div>
    );
  }
  return (
    // The session cookie authorizes this API file route. next/image would not send it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className="max-h-80 w-full rounded-lg border border-line object-cover"
      onError={() => {
        setFailed(true);
      }}
    />
  );
}

function TimeItem({
  label,
  minutes,
}: {
  label: string;
  minutes: number | null;
}): ReactElement {
  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-lg font-medium">{formatDuration(minutes)}</dd>
    </div>
  );
}

function isUnitChoice(value: string): value is UnitDisplayChoice {
  return value === 'resolved' || value === 'IMPERIAL' || value === 'METRIC';
}

function servingsFailure(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return 'Enter a number of servings greater than zero.';
}
