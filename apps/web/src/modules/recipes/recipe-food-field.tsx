'use client';

import { isAbortError, type FoodRecord, type RecipeResponse } from '@vita/core';
import { Field, FieldError, inputClassName } from '@vita/ui';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';

type IngredientHit =
  | { kind: 'food'; id: string; label: string; food: FoodRecord }
  | { kind: 'recipe'; id: string; label: string; recipe: RecipeResponse };

export function RecipeFoodField({
  id,
  label,
  labelContext,
  name,
  foodId,
  subRecipeId,
  excludeRecipeId = null,
  error,
  required = true,
  onChange,
}: {
  id: string;
  label: string;
  labelContext?: string;
  name: string;
  foodId: string | null;
  subRecipeId: string | null;
  excludeRecipeId?: string | null;
  error?: string;
  required?: boolean;
  onChange: (next: {
    name: string;
    foodId: string | null;
    subRecipeId: string | null;
  }) => void;
}): ReactElement {
  const { client } = useModules();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<IngredientHit[]>([]);
  const [resultQuery, setResultQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [searchError, setSearchError] = useState<string | null>(null);

  const searchText =
    query !== null && query.trim().length >= 2 ? query.trim() : null;
  const resultsMatch = resultQuery === searchText;
  const shownResults = resultsMatch ? results : [];
  const shownOpen = resultsMatch && open;

  useEffect(() => {
    if (client === null || searchText === null) {
      return;
    }
    const controller = new AbortController();
    const text = searchText;
    const timer = setTimeout(() => {
      void Promise.allSettled([
        client.searchFoods({ q: text, limit: 8 }, controller.signal),
        client.searchRecipes({ q: text }, controller.signal),
      ]).then(([foodsResult, recipesResult]) => {
        if (controller.signal.aborted) {
          return;
        }
        const hits: IngredientHit[] = [];
        const errors: string[] = [];
        if (recipesResult.status === 'fulfilled') {
          for (const recipe of recipesResult.value.recipes) {
            if (
              excludeRecipeId !== null &&
              recipe.id.toLowerCase() === excludeRecipeId.toLowerCase()
            ) {
              continue;
            }
            hits.push({
              kind: 'recipe',
              id: `recipe-${recipe.id}`,
              label: `Recipe: ${recipe.title}`,
              recipe,
            });
            if (hits.filter((hit) => hit.kind === 'recipe').length >= 8) {
              break;
            }
          }
        } else if (!isAbortError(recipesResult.reason)) {
          errors.push(
            apiErrorMessage(recipesResult.reason, 'Could not search recipes.'),
          );
        }
        if (foodsResult.status === 'fulfilled') {
          for (const food of foodsResult.value.foods) {
            hits.push({
              kind: 'food',
              id: `food-${food.id}`,
              label: foodLabel(food),
              food,
            });
          }
        } else if (!isAbortError(foodsResult.reason)) {
          errors.push(
            apiErrorMessage(foodsResult.reason, 'Could not search foods.'),
          );
        }
        if (
          foodsResult.status === 'rejected' &&
          isAbortError(foodsResult.reason)
        ) {
          return;
        }
        if (
          recipesResult.status === 'rejected' &&
          isAbortError(recipesResult.reason)
        ) {
          return;
        }
        setResults(hits);
        setResultQuery(text);
        setActive(0);
        setOpen(true);
        setSearchError(errors.length === 0 ? null : errors.join(' '));
      });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [client, excludeRecipeId, searchText]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      const target = event.target;
      if (!(target instanceof Node) || rootRef.current === null) {
        return;
      }
      if (!rootRef.current.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  function choose(hit: IngredientHit): void {
    setQuery(null);
    setOpen(false);
    setResults([]);
    setResultQuery(null);
    setSearchError(null);
    if (hit.kind === 'recipe') {
      onChange({
        name: hit.recipe.title,
        foodId: null,
        subRecipeId: hit.recipe.id,
      });
      return;
    }
    onChange({ name: hit.food.name, foodId: hit.food.id, subRecipeId: null });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (shownResults.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current) =>
        shownOpen ? Math.min(current + 1, shownResults.length - 1) : 0,
      );
      setOpen(true);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) => (shownOpen ? Math.max(current - 1, 0) : 0));
      setOpen(true);
    } else if (event.key === 'Enter' && shownOpen) {
      event.preventDefault();
      const hit = shownResults[active];
      if (hit !== undefined) {
        choose(hit);
      }
    }
  }

  const status = fieldStatus({
    name,
    foodId,
    subRecipeId,
    searching: searchText !== null && !resultsMatch,
    searchError,
    open: shownOpen,
    resultCount: shownResults.length,
    typed: searchText !== null,
  });
  const statusId = `${id}-status`;
  const searchErrorId = `${id}-search-error`;

  return (
    <div ref={rootRef} className="relative">
      <Field
        id={id}
        label={label}
        labelContext={labelContext}
        error={error}
        required={required}
        filled={name !== ''}
      >
        {(field) => (
          <input
            {...field}
            role="combobox"
            type="text"
            value={name}
            data-vita-control=""
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={shownOpen}
            aria-controls={shownOpen ? listId : undefined}
            aria-activedescendant={
              shownOpen ? `${listId}-option-${active}` : undefined
            }
            aria-describedby={[field['aria-describedby'], statusId]
              .filter(
                (value): value is string => value !== undefined && value !== '',
              )
              .join(' ')}
            className={inputClassName}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              setSearchError(null);
              onChange({ name: next, foodId: null, subRecipeId: null });
            }}
            onKeyDown={onKeyDown}
          />
        )}
      </Field>
      <p id={statusId} role="status" className="mt-1 text-sm text-muted">
        {status}
      </p>
      {searchError === null ? null : (
        <FieldError id={searchErrorId}>{searchError}</FieldError>
      )}
      {shownOpen && shownResults.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching foods and recipes"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line bg-surface p-1"
        >
          {shownResults.map((hit, index) => (
            <li key={hit.id} role="presentation">
              <button
                type="button"
                role="option"
                id={`${listId}-option-${index}`}
                aria-selected={index === active}
                className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-foreground"
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(hit);
                }}
              >
                {hit.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function fieldStatus(input: {
  name: string;
  foodId: string | null;
  subRecipeId: string | null;
  searching: boolean;
  searchError: string | null;
  open: boolean;
  resultCount: number;
  typed: boolean;
}): string {
  if (input.subRecipeId !== null) {
    return 'Linked to a saved recipe.';
  }
  if (input.foodId !== null) {
    return 'Linked to the food catalog.';
  }
  if (input.searching) {
    return 'Searching foods and recipes.';
  }
  if (input.open && input.resultCount > 0) {
    return `${input.resultCount} matching foods and recipes. Choose one, or leave this as free text.`;
  }
  if (
    input.typed &&
    input.open &&
    input.resultCount === 0 &&
    input.searchError === null
  ) {
    return 'No matching foods or recipes. This line will be saved as free text.';
  }
  if (input.name.trim() !== '') {
    return 'Free-text ingredient.';
  }
  return 'Type a food or recipe name to search, or enter free text.';
}

function foodLabel(food: FoodRecord): string {
  if (food.brand === null || food.brand.trim() === '') {
    return food.name;
  }
  return `${food.name} (${food.brand})`;
}
