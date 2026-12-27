'use client';

import { isAbortError, type FoodRecord } from '@vita/core';
import { Field, FieldError } from '@vita/ui';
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

const inputClassName =
  'mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-3 text-base text-foreground';

export function RecipeFoodField({
  id,
  label,
  name,
  foodId,
  error,
  required = true,
  onChange,
}: {
  id: string;
  label: string;
  name: string;
  foodId: string | null;
  error?: string;
  required?: boolean;
  onChange: (next: { name: string; foodId: string | null }) => void;
}): ReactElement {
  const { client } = useModules();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [results, setResults] = useState<FoodRecord[]>([]);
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
      void client.searchFoods({ q: text, limit: 8 }, controller.signal).then(
        (page) => {
          if (controller.signal.aborted) {
            return;
          }
          setResults(page.foods);
          setResultQuery(text);
          setActive(0);
          setOpen(true);
          setSearchError(null);
        },
        (caught: unknown) => {
          if (controller.signal.aborted || isAbortError(caught)) {
            return;
          }
          setResults([]);
          setResultQuery(text);
          setOpen(true);
          setSearchError(apiErrorMessage(caught, 'Could not search foods.'));
        },
      );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [client, searchText]);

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

  function choose(food: FoodRecord): void {
    setQuery(null);
    setOpen(false);
    setResults([]);
    setResultQuery(null);
    setSearchError(null);
    onChange({ name: food.name, foodId: food.id });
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
      const food = shownResults[active];
      if (food !== undefined) {
        choose(food);
      }
    }
  }

  const status = fieldStatus({
    name,
    foodId,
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
      <Field id={id} label={label} error={error} required={required}>
        {(field) => (
          <input
            {...field}
            role="combobox"
            type="text"
            value={name}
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
              onChange({ name: next, foodId: null });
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
          aria-label="Matching foods"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line bg-surface p-1"
        >
          {shownResults.map((food, index) => (
            <li key={food.id} role="presentation">
              <button
                type="button"
                role="option"
                id={`${listId}-option-${index}`}
                aria-selected={index === active}
                className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-foreground"
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(food);
                }}
              >
                {foodLabel(food)}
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
  searching: boolean;
  searchError: string | null;
  open: boolean;
  resultCount: number;
  typed: boolean;
}): string {
  if (input.foodId !== null) {
    return 'Linked to the food catalog.';
  }
  if (input.searching) {
    return 'Searching foods.';
  }
  if (input.open && input.resultCount > 0) {
    return `${input.resultCount} matching foods. Choose one, or leave this as free text.`;
  }
  if (
    input.typed &&
    input.open &&
    input.resultCount === 0 &&
    input.searchError === null
  ) {
    return 'No matching foods. This line will be saved as free text.';
  }
  if (input.name.trim() !== '') {
    return 'Free-text ingredient.';
  }
  return 'Type a food name to search, or enter free text.';
}

function foodLabel(food: FoodRecord): string {
  if (food.brand === null || food.brand.trim() === '') {
    return food.name;
  }
  return `${food.name} (${food.brand})`;
}
