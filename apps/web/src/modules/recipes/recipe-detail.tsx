'use client';

import {
  isAbortError,
  type ModuleSummary,
  type ModuleUnitSystemDetail,
  type RecipeIngredientResponse,
  type RecipeNutritionResponse,
  type RecipeResponse,
  type RecipeSubRecipeResponse,
} from '@vita/core';
import {
  ErrorState,
  FieldError,
  Icon,
  IconButton,
  LoadingState,
  PageHeader,
  SectionHeader,
  Select,
} from '@vita/ui';
import {
  BookOpen,
  Calendar,
  Hourglass,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { ModuleAvailability } from '../../components/module-screen';
import { useModules } from '../../components/modules-context';
import { NutritionFacts } from '../../components/nutrition-facts';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import {
  formatDuration,
  formatLastCooked,
  formatServings,
  httpUrl,
  partialNutritionNote,
  groupRecipeSections,
  presentIngredients,
  recipeTimeEntries,
  scaleIngredientQuantities,
  shownNutrients,
  stepServings,
  subRecipeTimeParts,
  subRecipeTotalPart,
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
    { fromServings: recipe.servings, toServings: acceptedServings },
  );
  const presentedById = new Map(
    ingredients.map((ingredient) => [ingredient.id, ingredient]),
  );
  const groupedIngredients = groupRecipeSections(
    [...recipe.ingredients].sort(
      (left, right) => left.position - right.position,
    ),
    recipe.ingredientHeadings,
  ).map((section) => ({
    heading: section.heading,
    items: section.items.flatMap((ingredient) => {
      const presented = presentedById.get(ingredient.id);
      return presented === undefined
        ? []
        : [viewIngredient(ingredient, presented)];
    }),
  }));
  const groupedSteps = groupRecipeSections(recipe.steps, recipe.stepHeadings);
  const steps = [...recipe.steps].sort(
    (left, right) => left.position - right.position,
  );
  const subRecipeUses = collectSubRecipeUses(recipe.ingredients);
  const servingsScale = {
    fromServings: recipe.servings,
    toServings: acceptedServings,
  };
  const source = recipe.sourceUrl === null ? null : httpUrl(recipe.sourceUrl);
  const timeEntries = recipeTimeEntries(
    recipe.prepMinutes,
    recipe.cookMinutes,
    recipe.extraTimes ?? [],
  );
  const nutrients =
    nutrition === null ? [] : shownNutrients(nutrition, scaled.factor);
  const partialNote =
    nutrition === null ? null : partialNutritionNote(nutrition);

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
      <RecipeTimeline
        lastCookedAt={recipe.lastCookedAt}
        timeEntries={timeEntries}
        servingsText={servingsText}
        servingsError={servingsError}
        scaledServings={scaled.toServings}
        storedServings={recipe.servings}
        onServingsChange={applyServings}
        onServingsStep={changeServings}
        onServingsReset={() => {
          applyServings(recipe.servings);
        }}
      />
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

      <section aria-label="Units" className="flex flex-col gap-4">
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
        ) : groupedIngredients.length === 1 &&
          groupedIngredients[0]?.heading === null ? (
          <IngredientList
            items={groupedIngredients[0].items}
            unitChoice={unitChoice}
            recipeSystem={recipe.unitSystem}
            settings={settings}
            servingsScale={servingsScale}
          />
        ) : (
          <div className="flex flex-col gap-5">
            {groupedIngredients.map((section, index) => (
              <div
                key={`${section.heading ?? 'ungrouped'}-${index}`}
                className="flex flex-col gap-3"
              >
                {section.heading === null ? null : (
                  <h3 className="border-b border-line pb-1 text-lg font-medium">
                    {section.heading}
                  </h3>
                )}
                <IngredientList
                  items={section.items}
                  unitChoice={unitChoice}
                  recipeSystem={recipe.unitSystem}
                  settings={settings}
                  servingsScale={servingsScale}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Preparation" className="flex flex-col gap-3">
        <SectionHeader title="Preparation" />
        {steps.length === 0 && subRecipeUses.length === 0 ? (
          <p role="status" className="text-muted">
            This recipe has no steps yet.
          </p>
        ) : steps.length === 0 ? null : groupedSteps.length === 1 &&
          groupedSteps[0]?.heading === null ? (
          <StepList items={groupedSteps[0].items} start={1} />
        ) : (
          <div className="flex flex-col gap-5">
            {groupedSteps.map((section, index) => {
              const start =
                groupedSteps
                  .slice(0, index)
                  .reduce((count, item) => count + item.items.length, 0) + 1;
              return (
                <div
                  key={`${section.heading ?? 'ungrouped'}-${index}`}
                  className="flex flex-col gap-3"
                >
                  {section.heading === null ? null : (
                    <h3 className="border-b border-line pb-1 text-lg font-medium">
                      {section.heading}
                    </h3>
                  )}
                  <StepList items={section.items} start={start} />
                </div>
              );
            })}
          </div>
        )}
        {subRecipeUses.map((use) => (
          <SubRecipeSteps key={use.id} ingredient={use} />
        ))}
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
          <NutritionFacts
            nutrients={nutrients}
            amountLabel="Per serving"
            secondaryAmountLabel="Total"
            partialNote={partialNote}
          />
        )}
      </section>
    </article>
  );
}

interface ViewIngredient {
  id: string;
  name: string;
  note: string | null;
  quantityText: string;
  keptAsEntered: boolean;
  subRecipeId: string | null;
  subRecipe: RecipeSubRecipeResponse | null;
}

interface ServingsScale {
  fromServings: string;
  toServings: string;
}

function viewIngredient(
  ingredient: RecipeIngredientResponse,
  presented: {
    name: string;
    note: string | null;
    quantityText: string;
    keptAsEntered: boolean;
  },
): ViewIngredient {
  return {
    id: ingredient.id,
    name: presented.name,
    note: presented.note,
    quantityText: presented.quantityText,
    keptAsEntered: presented.keptAsEntered,
    subRecipeId: ingredient.subRecipeId ?? null,
    subRecipe: ingredient.subRecipe ?? null,
  };
}

function collectSubRecipeUses(
  ingredients: readonly RecipeIngredientResponse[],
): RecipeIngredientResponse[] {
  const found: RecipeIngredientResponse[] = [];
  for (const ingredient of [...ingredients].sort(
    (left, right) => left.position - right.position,
  )) {
    if ((ingredient.subRecipeId ?? null) === null) {
      continue;
    }
    found.push(ingredient);
    if (ingredient.subRecipe !== undefined && ingredient.subRecipe !== null) {
      found.push(...collectSubRecipeUses(ingredient.subRecipe.ingredients));
    }
  }
  return found;
}

function IngredientList({
  items,
  unitChoice,
  recipeSystem,
  settings,
  servingsScale,
}: {
  items: readonly ViewIngredient[];
  unitChoice: UnitDisplayChoice;
  recipeSystem: RecipeResponse['unitSystem'];
  settings: ModuleUnitSystemDetail | null;
  servingsScale: ServingsScale;
}): ReactElement {
  return (
    <ul className="flex flex-col gap-3 pl-5">
      {items.map((ingredient) => (
        <li
          key={ingredient.id}
          className="relative flex flex-col gap-2 leading-7"
        >
          <IngredientBullet />
          <IngredientLine ingredient={ingredient} />
          {ingredient.subRecipeId === null ? null : (
            <SubRecipeIngredients
              ingredient={ingredient}
              unitChoice={unitChoice}
              recipeSystem={recipeSystem}
              settings={settings}
              servingsScale={servingsScale}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function IngredientBullet(): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="absolute top-[0.7em] -left-[0.85rem] size-2 rounded-full bg-foreground"
    />
  );
}

function IngredientLine({
  ingredient,
}: {
  ingredient: ViewIngredient;
}): ReactElement {
  const linked =
    ingredient.subRecipeId !== null && ingredient.subRecipe !== null;
  return (
    <div className="flex flex-col gap-1 leading-7">
      <p>
        <span className="font-medium">{ingredient.quantityText}</span>{' '}
        {linked && ingredient.subRecipe !== null ? (
          <Link
            href={`/recipes/${ingredient.subRecipe.id}`}
            className="underline"
          >
            {ingredient.subRecipe.title}
          </Link>
        ) : (
          ingredient.name
        )}
      </p>
      {ingredient.note === null ? null : (
        <p className="text-sm text-muted">{ingredient.note}</p>
      )}
      {ingredient.keptAsEntered ? (
        <p className="text-sm text-muted">Shown as entered.</p>
      ) : null}
    </div>
  );
}

function SubRecipeIngredients({
  ingredient,
  unitChoice,
  recipeSystem,
  settings,
  servingsScale,
}: {
  ingredient: ViewIngredient;
  unitChoice: UnitDisplayChoice;
  recipeSystem: RecipeResponse['unitSystem'];
  settings: ModuleUnitSystemDetail | null;
  servingsScale: ServingsScale;
}): ReactElement {
  if (ingredient.subRecipe === null) {
    return (
      <p role="status" className="text-sm text-muted">
        This sub-recipe is unavailable.
      </p>
    );
  }
  const subRecipe = ingredient.subRecipe;
  const scaled = scaleIngredientQuantities(
    {
      servings: servingsScale.fromServings,
      ingredients: subRecipe.ingredients,
    },
    servingsScale.toServings,
  );
  const presented = presentIngredients(
    subRecipe.ingredients,
    scaled.quantities,
    unitChoice,
    recipeSystem,
    settings,
    servingsScale,
  );
  const presentedById = new Map(presented.map((item) => [item.id, item]));
  const grouped = groupRecipeSections(
    [...subRecipe.ingredients].sort(
      (left, right) => left.position - right.position,
    ),
    subRecipe.ingredientHeadings,
  ).map((section) => ({
    heading: section.heading,
    items: section.items.flatMap((line) => {
      const view = presentedById.get(line.id);
      return view === undefined ? [] : [viewIngredient(line, view)];
    }),
  }));
  return (
    <div className="flex flex-col gap-3 border-l border-line pl-4">
      <h3 className="border-b border-line pb-1 text-lg font-medium">
        <Link href={`/recipes/${subRecipe.id}`} className="underline">
          {subRecipe.title}
        </Link>
      </h3>
      {grouped.length === 1 && grouped[0]?.heading === null ? (
        <IngredientList
          items={grouped[0].items}
          unitChoice={unitChoice}
          recipeSystem={recipeSystem}
          settings={settings}
          servingsScale={servingsScale}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map((section, index) => (
            <div
              key={`${section.heading ?? 'ungrouped'}-${index}`}
              className="flex flex-col gap-3"
            >
              {section.heading === null ? null : (
                <h4 className="text-base font-medium">{section.heading}</h4>
              )}
              <IngredientList
                items={section.items}
                unitChoice={unitChoice}
                recipeSystem={recipeSystem}
                settings={settings}
                servingsScale={servingsScale}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SubRecipeSteps({
  ingredient,
}: {
  ingredient: RecipeIngredientResponse;
}): ReactElement {
  if (ingredient.subRecipe === undefined || ingredient.subRecipe === null) {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="border-b border-line pb-1 text-lg font-medium">
          {ingredient.name}
        </h3>
        <p role="status" className="text-sm text-muted">
          This sub-recipe is unavailable.
        </p>
      </div>
    );
  }
  const subRecipe = ingredient.subRecipe;
  const extraTimes = subRecipe.extraTimes ?? [];
  const times = subRecipeTimeParts(
    subRecipe.prepMinutes,
    subRecipe.cookMinutes,
    extraTimes,
  );
  const totalOnly = subRecipeTotalPart(
    subRecipe.prepMinutes,
    subRecipe.cookMinutes,
    extraTimes,
  );
  const grouped = groupRecipeSections(subRecipe.steps, subRecipe.stepHeadings);
  const steps = [...subRecipe.steps].sort(
    (left, right) => left.position - right.position,
  );
  return (
    <div className="flex flex-col gap-3">
      <h3 className="border-b border-line pb-1 text-lg font-medium">
        <Link href={`/recipes/${subRecipe.id}`} className="underline">
          {subRecipe.title}
        </Link>
      </h3>
      {times.length === 0 ? null : (
        <>
          <p className="hidden flex-wrap gap-x-3 text-sm text-muted sm:flex">
            {times.map((part) => (
              <span key={part}>{part}</span>
            ))}
          </p>
          {totalOnly === null ? null : (
            <p className="text-sm text-muted sm:hidden">{totalOnly}</p>
          )}
        </>
      )}
      {steps.length === 0 ? (
        <p role="status" className="text-sm text-muted">
          This sub-recipe has no steps yet.
        </p>
      ) : grouped.length === 1 && grouped[0]?.heading === null ? (
        <StepList items={grouped[0].items} start={1} />
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map((section, index) => {
            const start =
              grouped
                .slice(0, index)
                .reduce((count, item) => count + item.items.length, 0) + 1;
            return (
              <div
                key={`${section.heading ?? 'ungrouped'}-${index}`}
                className="flex flex-col gap-3"
              >
                {section.heading === null ? null : (
                  <h4 className="text-base font-medium">{section.heading}</h4>
                )}
                <StepList items={section.items} start={start} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StepList({
  items,
  start,
}: {
  items: readonly { id: string; text: string }[];
  start: number;
}): ReactElement {
  return (
    <ol start={start} className="flex list-decimal flex-col gap-3 pl-5">
      {items.map((step) => (
        <li key={step.id} className="leading-7">
          {step.text}
        </li>
      ))}
    </ol>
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

function RecipeTimeline({
  lastCookedAt,
  timeEntries,
  servingsText,
  servingsError,
  scaledServings,
  storedServings,
  onServingsChange,
  onServingsStep,
  onServingsReset,
}: {
  lastCookedAt: string | null;
  timeEntries: readonly { key: string; label: string; minutes: number }[];
  servingsText: string;
  servingsError: string | undefined;
  scaledServings: string;
  storedServings: string;
  onServingsChange: (value: string) => void;
  onServingsStep: (delta: 1 | -1) => void;
  onServingsReset: () => void;
}): ReactElement {
  const connected = timeEntries.length > 0;
  return (
    <div className="flex flex-col gap-5">
      <LastCooked lastCookedAt={lastCookedAt} />
      <ol aria-label="Times and servings" className="flex flex-col">
        {timeEntries.map((entry, index) => (
          <TimelineItem
            key={entry.key}
            icon={Hourglass}
            label={entry.label}
            connected={connected}
            first={index === 0}
          >
            <p className="text-lg leading-none font-medium">
              {formatDuration(entry.minutes)}
            </p>
          </TimelineItem>
        ))}
        <TimelineItem
          icon={Utensils}
          label="Servings"
          connected={connected}
          first={!connected}
          last
        >
          <ServingsStepper
            servingsText={servingsText}
            servingsError={servingsError}
            scaledServings={scaledServings}
            storedServings={storedServings}
            onServingsChange={onServingsChange}
            onServingsStep={onServingsStep}
            onServingsReset={onServingsReset}
          />
        </TimelineItem>
      </ol>
    </div>
  );
}

function ServingsStepper({
  servingsText,
  servingsError,
  scaledServings,
  storedServings,
  onServingsChange,
  onServingsStep,
  onServingsReset,
}: {
  servingsText: string;
  servingsError: string | undefined;
  scaledServings: string;
  storedServings: string;
  onServingsChange: (value: string) => void;
  onServingsStep: (delta: 1 | -1) => void;
  onServingsReset: () => void;
}): ReactElement {
  const errorId = 'recipe-servings-error';
  const changed =
    servingsText !== storedServings || scaledServings !== storedServings;
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-2">
        <div className="inline-flex items-stretch overflow-hidden rounded-lg border border-line bg-surface">
          <button
            type="button"
            aria-label="Decrease servings"
            className="inline-flex h-11 w-11 items-center justify-center text-foreground"
            onClick={() => {
              onServingsStep(-1);
            }}
          >
            <Icon icon={Minus} size={20} />
          </button>
          <input
            id="recipe-servings"
            aria-label="Servings"
            inputMode="decimal"
            value={servingsText}
            aria-invalid={servingsError === undefined ? undefined : true}
            aria-describedby={servingsError === undefined ? undefined : errorId}
            className="h-11 w-12 border-x border-line bg-surface text-center text-base text-foreground"
            onChange={(event) => {
              onServingsChange(event.target.value);
            }}
          />
          <button
            type="button"
            aria-label="Increase servings"
            className="inline-flex h-11 w-11 items-center justify-center text-foreground"
            onClick={() => {
              onServingsStep(1);
            }}
          >
            <Icon icon={Plus} size={20} />
          </button>
        </div>
        {changed ? (
          <IconButton
            label={`Reset to ${formatServings(storedServings)}`}
            icon={RotateCcw}
            onClick={onServingsReset}
          />
        ) : null}
      </div>
      {servingsError === undefined ? null : (
        <FieldError id={errorId}>{servingsError}</FieldError>
      )}
      <p role="status" className="sr-only">
        Showing amounts for {formatServings(scaledServings)}.
      </p>
    </div>
  );
}

function TimelineItem({
  icon,
  label,
  connected = false,
  first = false,
  last = false,
  children,
}: {
  icon: LucideIcon;
  label: string;
  connected?: boolean;
  first?: boolean;
  last?: boolean;
  children: ReactNode;
}): ReactElement {
  if (last) {
    return (
      <li className="flex gap-3">
        <div className="flex w-10 shrink-0 flex-col items-center self-stretch">
          {connected ? (
            <span
              aria-hidden="true"
              data-timeline-connector=""
              className="w-px flex-1 bg-line"
            />
          ) : (
            <span aria-hidden="true" className="flex-1" />
          )}
          <span className="flex size-10 items-center justify-center rounded-full bg-foreground text-background">
            <Icon icon={icon} size={20} />
          </span>
          <span aria-hidden="true" className="flex-1" />
        </div>
        <div className="flex min-h-10 min-w-0 flex-1 flex-col justify-center gap-0.5">
          <p className="text-sm leading-none text-muted">{label}</p>
          {children}
        </div>
      </li>
    );
  }
  return (
    <li className="flex flex-col">
      <TimelineGap show={connected && !first} />
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <Icon icon={icon} size={20} />
        </span>
        <div className="flex min-h-10 min-w-0 flex-1 flex-col justify-center gap-0.5">
          <p className="text-sm leading-none text-muted">{label}</p>
          {children}
        </div>
      </div>
      <TimelineGap show={connected && !last} />
    </li>
  );
}

function TimelineGap({ show }: { show: boolean }): ReactElement | null {
  if (!show) {
    return null;
  }
  return (
    <span aria-hidden="true" className="flex w-10 justify-center">
      <span data-timeline-connector="" className="h-3 w-px bg-line" />
    </span>
  );
}

function LastCooked({
  lastCookedAt,
}: {
  lastCookedAt: string | null;
}): ReactElement | null {
  if (lastCookedAt === null) {
    return null;
  }
  return (
    <div className="flex items-center gap-3">
      <div className="flex w-10 shrink-0 items-center justify-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-foreground text-background">
          <Icon icon={Calendar} size={20} />
        </span>
      </div>
      <div className="flex min-h-10 min-w-0 flex-1 flex-col justify-center gap-0.5">
        <p className="text-sm leading-none text-muted">Last cooked</p>
        <p className="text-lg leading-none font-medium">
          <time dateTime={lastCookedAt}>{formatLastCooked(lastCookedAt)}</time>
        </p>
      </div>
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
