'use client';

import {
  isAbortError,
  type ApiClient,
  type FoodLogEntryResponse,
  type FoodLogUpdateInput,
  type FoodLogWriteInput,
  type FoodRecord,
  type RecipeResponse,
} from '@vita/core';
import {
  Button,
  Field,
  Form,
  Input,
  Select,
  Sheet,
  Tabs,
  Textarea,
  inputClassName,
} from '@vita/ui';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
} from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import {
  defaultTimeForDay,
  eatenAtFromDayAndTime,
  positiveDecimal,
  timeInputValue,
  unitChoices,
} from './food-log-display';

const fileFieldClassName =
  'mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-3 text-base text-foreground';

type EntrySource = 'recipe' | 'food' | 'free-text';

export function FoodLogEntrySheet({
  client,
  open,
  date,
  userId,
  recipesEnabled,
  entry,
  onClose,
  onSaved,
}: {
  client: ApiClient;
  open: boolean;
  date: string;
  userId: string;
  recipesEnabled: boolean;
  entry: FoodLogEntryResponse | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}): ReactElement {
  const editing = entry !== null;
  const initialSource: EntrySource =
    entry?.recipeId !== null && entry?.recipeId !== undefined
      ? 'recipe'
      : entry?.foodId !== null && entry?.foodId !== undefined
        ? 'food'
        : 'free-text';
  const [source, setSource] = useState<EntrySource>(
    recipesEnabled
      ? initialSource
      : initialSource === 'recipe'
        ? 'free-text'
        : initialSource,
  );
  const [recipeQuery, setRecipeQuery] = useState('');
  const [recipes, setRecipes] = useState<RecipeResponse[]>([]);
  const [recipeId, setRecipeId] = useState(entry?.recipeId ?? '');
  const [foodQuery, setFoodQuery] = useState(entry?.food?.name ?? '');
  const [foods, setFoods] = useState<FoodRecord[]>([]);
  const [foodId, setFoodId] = useState(entry?.foodId ?? '');
  const [title, setTitle] = useState(entry?.title ?? '');
  const [servings, setServings] = useState(entry?.servings ?? '1');
  const [quantity, setQuantity] = useState(entry?.quantity ?? '1');
  const [unit, setUnit] = useState(entry?.unit ?? 'g');
  const [time, setTime] = useState(
    entry === null ? defaultTimeForDay(date) : timeInputValue(entry.eatenAt),
  );
  const [note, setNote] = useState(entry?.note ?? '');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    content?: string;
    servings?: string;
    quantity?: string;
    unit?: string;
    time?: string;
  }>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const existingPhotoUrl =
    entry?.photo === null || entry === null
      ? null
      : (entry.photo.thumbnailUrl ?? entry.photo.contentUrl);

  const dirty =
    source !==
      (recipesEnabled
        ? initialSource
        : initialSource === 'recipe'
          ? 'free-text'
          : initialSource) ||
    recipeId !== (entry?.recipeId ?? '') ||
    foodId !== (entry?.foodId ?? '') ||
    title !== (entry?.title ?? '') ||
    servings !== (entry?.servings ?? '1') ||
    quantity !== (entry?.quantity ?? '1') ||
    unit !== (entry?.unit ?? 'g') ||
    time !==
      (entry === null
        ? defaultTimeForDay(date)
        : timeInputValue(entry.eatenAt)) ||
    note !== (entry?.note ?? '') ||
    photoFile !== null ||
    removePhoto;

  useEffect(() => {
    if (!open || !recipesEnabled || source !== 'recipe') {
      return;
    }
    const controller = new AbortController();
    const query = recipeQuery.trim();
    const timer = setTimeout(() => {
      void client
        .searchRecipes(query === '' ? {} : { q: query }, controller.signal)
        .then(
          (page) => {
            if (controller.signal.aborted) {
              return;
            }
            setRecipes(
              page.recipes.filter((recipe) => recipe.moduleId === 'recipes'),
            );
            setSearchError(null);
          },
          (caught: unknown) => {
            if (controller.signal.aborted || isAbortError(caught)) {
              return;
            }
            setRecipes([]);
            setSearchError(
              apiErrorMessage(caught, 'Could not search recipes.'),
            );
          },
        );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [client, open, recipeQuery, recipesEnabled, source]);

  useEffect(() => {
    if (!open || source !== 'food') {
      return;
    }
    const text = foodQuery.trim();
    if (text.length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void client.searchFoods({ q: text, limit: 8 }, controller.signal).then(
        (page) => {
          if (controller.signal.aborted) {
            return;
          }
          setFoods(page.foods);
          setSearchError(null);
        },
        (caught: unknown) => {
          if (controller.signal.aborted || isAbortError(caught)) {
            return;
          }
          setFoods([]);
          setSearchError(apiErrorMessage(caught, 'Could not search foods.'));
        },
      );
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [client, foodQuery, open, source]);

  function replacePreview(next: string | null): void {
    if (previewRef.current !== null) {
      URL.revokeObjectURL(previewRef.current);
    }
    previewRef.current = next;
    setPreviewUrl(next);
  }

  function choosePhoto(file: File | null): void {
    setPhotoFile(file);
    replacePreview(file === null ? null : URL.createObjectURL(file));
    setRemovePhoto(false);
  }

  function requestClose(): void {
    if (dirty && !confirming) {
      setConfirming(true);
      return;
    }
    onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const nextErrors: {
      content?: string;
      servings?: string;
      quantity?: string;
      unit?: string;
      time?: string;
    } = {};
    if (!/^\d{2}:\d{2}$/.test(time)) {
      nextErrors.time = 'Enter a time as hours and minutes.';
    }
    if (source === 'recipe') {
      if (recipeId === '') {
        nextErrors.content = 'Choose a recipe.';
      }
      if (positiveDecimal(servings) === null) {
        nextErrors.servings = 'Servings must be a positive number.';
      }
    } else if (source === 'food') {
      if (foodId === '') {
        nextErrors.content = 'Choose a food from the catalog.';
      }
      if (positiveDecimal(quantity) === null) {
        nextErrors.quantity = 'Quantity must be a positive number.';
      }
      if (unit.trim() === '') {
        nextErrors.unit = 'Choose a unit.';
      }
    } else if (title.trim() === '') {
      nextErrors.content = 'Enter what was eaten.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    let eatenAt: string;
    try {
      eatenAt = eatenAtFromDayAndTime(date, time);
    } catch {
      setFieldErrors({ time: 'Enter a time as hours and minutes.' });
      return;
    }

    const payload = buildPayload({
      source,
      userId,
      eatenAt,
      recipeId,
      foodId,
      title,
      servings,
      quantity,
      unit,
      note,
    });

    setPending(true);
    setFormError(undefined);
    try {
      const saved =
        entry === null
          ? await client.createFoodLogEntry(payload)
          : await client.updateFoodLogEntry(entry.id, payload);
      if (photoFile !== null) {
        try {
          await client.attachFoodLogPhoto(saved.id, photoFile);
        } catch (caught: unknown) {
          onSaved(
            `The entry was saved, but the photo could not be uploaded. ${apiErrorMessage(caught, 'Try the photo again.')}`,
          );
          return;
        }
      } else if (removePhoto && entry?.photo !== null && entry !== null) {
        try {
          await client.removeFoodLogPhoto(saved.id);
        } catch (caught: unknown) {
          onSaved(
            `The entry was saved, but the photo could not be removed. ${apiErrorMessage(caught, 'Try again.')}`,
          );
          return;
        }
      }
      onSaved(entry === null ? 'Entry added.' : 'Entry updated.');
    } catch (caught: unknown) {
      setFormError(
        apiErrorMessage(caught, 'Could not save this food log entry.'),
      );
    } finally {
      setPending(false);
    }
  }

  const sourceTabs = [
    ...(recipesEnabled
      ? [
          {
            id: 'recipe',
            label: 'Recipe',
            children: (
              <RecipePicker
                query={recipeQuery}
                recipes={recipes}
                recipeId={recipeId}
                error={fieldErrors.content}
                searchError={searchError}
                onQuery={setRecipeQuery}
                onChoose={(recipe) => {
                  setRecipeId(recipe.id);
                  setTitle(recipe.title);
                  setServings(recipe.servings);
                  setFieldErrors((current) => ({
                    ...current,
                    content: undefined,
                  }));
                }}
              />
            ),
          },
        ]
      : []),
    {
      id: 'food',
      label: 'Food',
      children: (
        <FoodPicker
          query={foodQuery}
          foods={foodQuery.trim().length < 2 ? [] : foods}
          foodId={foodId}
          error={fieldErrors.content}
          searchError={searchError}
          onQuery={(value) => {
            setFoodQuery(value);
            setFoodId('');
          }}
          onChoose={(food) => {
            setFoodId(food.id);
            setFoodQuery(food.name);
            setTitle(food.name);
            setFieldErrors((current) => ({
              ...current,
              content: undefined,
            }));
          }}
        />
      ),
    },
    {
      id: 'free-text',
      label: 'Free text',
      children: (
        <Input
          id="food-log-title"
          label="What was eaten"
          value={title}
          required
          error={fieldErrors.content}
          maxLength={200}
          onChange={(value) => {
            setTitle(value);
            setFieldErrors((current) => ({
              ...current,
              content: undefined,
            }));
          }}
        />
      ),
    },
  ];

  return (
    <Sheet
      open={open}
      title={editing ? 'Edit entry' : 'Add entry'}
      description="Log a recipe, a catalog food, or free text. Times use the UTC day shown on the page."
      onClose={requestClose}
      error={formError}
    >
      {confirming ? (
        <div className="flex flex-col gap-3">
          <p>Discard unsaved changes to this entry?</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="danger" onClick={onClose}>
              Discard
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep editing
            </Button>
          </div>
        </div>
      ) : (
        <Form
          markerMode="optional"
          className="flex flex-col gap-4"
          onSubmit={(event) => void save(event)}
        >
          <Tabs
            label="How to log this entry"
            value={source}
            onChange={(id) => {
              if (id === 'recipe' || id === 'food' || id === 'free-text') {
                setSource(id);
                setFieldErrors({});
                setSearchError(null);
              }
            }}
            tabs={sourceTabs}
          />
          {source === 'recipe' ? (
            <Input
              id="food-log-servings"
              label="Servings"
              value={servings}
              required
              error={fieldErrors.servings}
              inputMode="decimal"
              onChange={(value) => {
                setServings(value);
                setFieldErrors((current) => ({
                  ...current,
                  servings: undefined,
                }));
              }}
            />
          ) : null}
          {source === 'food' ? (
            <>
              <Input
                id="food-log-quantity"
                label="Quantity"
                value={quantity}
                required
                error={fieldErrors.quantity}
                inputMode="decimal"
                onChange={(value) => {
                  setQuantity(value);
                  setFieldErrors((current) => ({
                    ...current,
                    quantity: undefined,
                  }));
                }}
              />
              <Select
                id="food-log-unit"
                label="Unit"
                value={unit}
                required
                error={fieldErrors.unit}
                options={unitChoices()}
                onChange={setUnit}
              />
            </>
          ) : null}
          <Field
            id="food-log-time"
            label="Time"
            description="UTC time on the selected day."
            error={fieldErrors.time}
            required
            alwaysRaised
          >
            {(field) => (
              <input
                {...field}
                type="time"
                value={time}
                data-vita-control=""
                className={inputClassName}
                onChange={(event) => {
                  setTime(event.target.value);
                  setFieldErrors((current) => ({
                    ...current,
                    time: undefined,
                  }));
                }}
              />
            )}
          </Field>
          <Textarea
            id="food-log-note"
            label="Note"
            value={note}
            maxLength={2000}
            onChange={setNote}
          />
          <section aria-label="Photo" className="flex flex-col gap-3">
            <p className="text-sm font-medium">Photo</p>
            <p className="text-sm text-muted">
              Optional. JPEG, PNG, or WebP. The photo stays personal to this
              food log.
            </p>
            {previewUrl !== null ? (
              <PhotoPreview
                src={previewUrl}
                caption={photoFile?.name ?? 'New photo'}
              />
            ) : null}
            {previewUrl === null &&
            existingPhotoUrl !== null &&
            !removePhoto ? (
              <PhotoPreview src={existingPhotoUrl} caption="Current photo" />
            ) : null}
            {removePhoto && previewUrl === null ? (
              <p role="status">Photo will be removed when you save.</p>
            ) : null}
            <label htmlFor="food-log-photo" className="text-sm font-medium">
              {existingPhotoUrl !== null || previewUrl !== null
                ? 'Replace photo'
                : 'Add photo'}
              <input
                id="food-log-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={pending}
                className={fileFieldClassName}
                onChange={(event) => {
                  choosePhoto(event.target.files?.[0] ?? null);
                }}
              />
            </label>
            {previewUrl !== null ||
            (existingPhotoUrl !== null && !removePhoto) ? (
              <Button
                type="button"
                variant="danger"
                disabled={pending}
                onClick={() => {
                  choosePhoto(null);
                  setRemovePhoto(existingPhotoUrl !== null);
                }}
              >
                Remove photo
              </Button>
            ) : null}
          </section>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" pending={pending}>
              {editing ? 'Save entry' : 'Add entry'}
            </Button>
            <Button type="button" variant="secondary" onClick={requestClose}>
              Cancel
            </Button>
          </div>
        </Form>
      )}
    </Sheet>
  );
}

function RecipePicker({
  query,
  recipes,
  recipeId,
  error,
  searchError,
  onQuery,
  onChoose,
}: {
  query: string;
  recipes: readonly RecipeResponse[];
  recipeId: string;
  error?: string;
  searchError: string | null;
  onQuery: (value: string) => void;
  onChoose: (recipe: RecipeResponse) => void;
}): ReactElement {
  return (
    <div className="flex flex-col gap-3">
      <Input
        id="food-log-recipe-search"
        label="Search recipes"
        type="search"
        value={query}
        error={error}
        onChange={onQuery}
      />
      {searchError === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {searchError}
        </p>
      )}
      {recipes.length === 0 ? (
        <p className="text-muted">No recipes match that search.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Recipe results">
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <Button
                type="button"
                variant={recipe.id === recipeId ? 'primary' : 'secondary'}
                className="w-full justify-start"
                onClick={() => {
                  onChoose(recipe);
                }}
              >
                {recipe.title}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FoodPicker({
  query,
  foods,
  foodId,
  error,
  searchError,
  onQuery,
  onChoose,
}: {
  query: string;
  foods: readonly FoodRecord[];
  foodId: string;
  error?: string;
  searchError: string | null;
  onQuery: (value: string) => void;
  onChoose: (food: FoodRecord) => void;
}): ReactElement {
  return (
    <div className="flex flex-col gap-3">
      <Input
        id="food-log-food-search"
        label="Search foods"
        type="search"
        value={query}
        error={error}
        description="Type at least two letters."
        onChange={onQuery}
      />
      {searchError === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {searchError}
        </p>
      )}
      {foods.length === 0 ? (
        <p className="text-muted">
          {query.trim().length < 2
            ? 'Search the food catalog to log a measured amount.'
            : 'No foods match that search.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Food results">
          {foods.map((food) => (
            <li key={food.id}>
              <Button
                type="button"
                variant={food.id === foodId ? 'primary' : 'secondary'}
                className="w-full justify-start"
                onClick={() => {
                  onChoose(food);
                }}
              >
                {food.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PhotoPreview({
  src,
  caption,
}: {
  src: string;
  caption: string;
}): ReactElement {
  return (
    <figure className="flex flex-col gap-2">
      {/* The session cookie authorizes this API file route. next/image would not send it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="max-h-64 w-full rounded-lg border border-line object-cover"
      />
      <figcaption className="text-sm text-muted">{caption}</figcaption>
    </figure>
  );
}

function buildPayload({
  source,
  userId,
  eatenAt,
  recipeId,
  foodId,
  title,
  servings,
  quantity,
  unit,
  note,
}: {
  source: EntrySource;
  userId: string;
  eatenAt: string;
  recipeId: string;
  foodId: string;
  title: string;
  servings: string;
  quantity: string;
  unit: string;
  note: string;
}): FoodLogWriteInput & FoodLogUpdateInput {
  const trimmedNote = note.trim() === '' ? null : note.trim();
  if (source === 'recipe') {
    return {
      userId,
      eatenAt,
      recipeId,
      foodId: null,
      title: title.trim() === '' ? null : title.trim(),
      servings,
      quantity: null,
      unit: null,
      note: trimmedNote,
    };
  }
  if (source === 'food') {
    return {
      userId,
      eatenAt,
      recipeId: null,
      foodId,
      title: title.trim() === '' ? null : title.trim(),
      servings: null,
      quantity,
      unit,
      note: trimmedNote,
    };
  }
  return {
    userId,
    eatenAt,
    recipeId: null,
    foodId: null,
    title: title.trim(),
    servings: null,
    quantity: null,
    unit: null,
    note: trimmedNote,
  };
}
