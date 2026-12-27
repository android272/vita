'use client';

import type {
  ApiClient,
  CreateMealPlanEntryRequest,
  MealPlanEntryResponse,
  MealSlotResponse,
  RecipeResponse,
  UpdateMealPlanEntryRequest,
} from '@vita/core';
import { isAbortError } from '@vita/core';
import {
  Button,
  FormMarkerProvider,
  FormRequiredLegend,
  Input,
  Select,
  Sheet,
  Textarea,
} from '@vita/ui';
import { useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import {
  formatDayLabel,
  positiveServings,
  weekDates,
} from './meal-plan-display';

export interface MealPlanDraftTarget {
  date: string;
  slotId: string;
  recipe: RecipeResponse | null;
}

export function MealPlanEntrySheet({
  client,
  open,
  weekStart,
  slots,
  recipes,
  recipesAvailable,
  target,
  entry,
  onClose,
  onSaved,
}: {
  client: ApiClient;
  open: boolean;
  weekStart: string;
  slots: readonly MealSlotResponse[];
  recipes: readonly RecipeResponse[];
  recipesAvailable: boolean;
  target: MealPlanDraftTarget | null;
  entry: MealPlanEntryResponse | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}): ReactElement {
  const editing = entry !== null;
  const [date, setDate] = useState(entry?.date ?? target?.date ?? weekStart);
  const [slotId, setSlotId] = useState(
    entry?.slotId ?? target?.slotId ?? slots[0]?.id ?? '',
  );
  const [recipeId, setRecipeId] = useState(
    entry?.recipeId ?? target?.recipe?.id ?? '',
  );
  const [title, setTitle] = useState(entry?.title ?? '');
  const [servings, setServings] = useState(
    entry?.servings ?? target?.recipe?.servings ?? '1',
  );
  const [note, setNote] = useState(entry?.note ?? '');
  const [fieldErrors, setFieldErrors] = useState<{
    meal?: string;
    servings?: string;
    slotId?: string;
  }>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const dirty =
    date !== (entry?.date ?? target?.date ?? weekStart) ||
    slotId !== (entry?.slotId ?? target?.slotId ?? slots[0]?.id ?? '') ||
    recipeId !== (entry?.recipeId ?? target?.recipe?.id ?? '') ||
    title !== (entry?.title ?? '') ||
    servings !== (entry?.servings ?? target?.recipe?.servings ?? '1') ||
    note !== (entry?.note ?? '');

  function requestClose(): void {
    if (dirty && !confirming) {
      setConfirming(true);
      return;
    }
    onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const nextErrors: { meal?: string; servings?: string; slotId?: string } =
      {};
    const parsedServings = positiveServings(servings);
    if (parsedServings === null) {
      nextErrors.servings = 'Servings must be a positive number.';
    }
    if (slotId === '') {
      nextErrors.slotId = 'Choose a meal slot.';
    }
    const trimmedTitle = title.trim();
    if (recipeId === '' && trimmedTitle === '') {
      nextErrors.meal = 'Choose a recipe or enter a meal title.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || parsedServings === null) {
      return;
    }
    setPending(true);
    setFormError(undefined);
    try {
      if (entry === null) {
        const body: CreateMealPlanEntryRequest = {
          date,
          slotId,
          servings: parsedServings,
          note: note.trim() === '' ? null : note.trim(),
        };
        if (recipeId !== '') {
          body.recipeId = recipeId;
        }
        if (trimmedTitle !== '') {
          body.title = trimmedTitle;
        }
        await client.createMealPlanEntry(body);
        onSaved('Meal added to the plan.');
      } else {
        const body: UpdateMealPlanEntryRequest = {
          date,
          slotId,
          recipeId: recipeId === '' ? null : recipeId,
          title: trimmedTitle === '' ? null : trimmedTitle,
          servings: parsedServings,
          note: note.trim() === '' ? null : note.trim(),
        };
        await client.updateMealPlanEntry(entry.id, body);
        onSaved('Meal updated.');
      }
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setFormError(apiErrorMessage(error, 'Could not save this meal.'));
      }
    } finally {
      setPending(false);
    }
  }

  const recipeOptions = [
    { value: '', label: 'No recipe — use a title' },
    ...recipes.map((recipe) => ({ value: recipe.id, label: recipe.title })),
  ];
  if (
    recipeId !== '' &&
    !recipeOptions.some((option) => option.value === recipeId)
  ) {
    recipeOptions.push({
      value: recipeId,
      label: entry?.recipe?.title ?? 'Linked recipe',
    });
  }

  return (
    <Sheet
      open={open}
      title={editing ? 'Edit meal' : 'Add to plan'}
      description={
        editing
          ? 'Change the recipe, title, servings, day, or slot.'
          : 'Choose a recipe or type a meal title, then set servings and an optional note.'
      }
      onClose={requestClose}
      error={formError}
    >
      {confirming ? (
        <div className="flex flex-col gap-3">
          <p>Discard unsaved changes to this meal?</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Keep editing
            </Button>
            <Button type="button" variant="danger" onClick={onClose}>
              Discard changes
            </Button>
          </div>
        </div>
      ) : (
        <FormMarkerProvider mode="required">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => void save(event)}
          >
            <FormRequiredLegend />
            {recipesAvailable ? (
              <Select
                id="meal-plan-recipe"
                label="Recipe"
                value={recipeId}
                options={recipeOptions}
                onChange={(value) => {
                  setRecipeId(value);
                  setFieldErrors((current) => ({
                    ...current,
                    meal: undefined,
                  }));
                }}
              />
            ) : (
              <p className="text-muted">
                Recipes is turned off, so this meal needs a title.
              </p>
            )}
            <Input
              id="meal-plan-title"
              label="Meal title"
              description="Required when no recipe is selected. You can also add a title beside a recipe."
              value={title}
              error={fieldErrors.meal}
              onChange={(value) => {
                setTitle(value);
                setFieldErrors((current) => ({ ...current, meal: undefined }));
              }}
              maxLength={200}
            />
            <Input
              id="meal-plan-servings"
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
            <Select
              id="meal-plan-date"
              label="Day"
              value={date}
              required
              options={weekDates(weekStart).map((day) => ({
                value: day,
                label: formatDayLabel(day),
              }))}
              onChange={setDate}
            />
            <Select
              id="meal-plan-slot"
              label="Meal slot"
              value={slotId}
              required
              error={fieldErrors.slotId}
              options={slots.map((slot) => ({
                value: slot.id,
                label: slot.name,
              }))}
              onChange={setSlotId}
            />
            <Textarea
              id="meal-plan-note"
              label="Note"
              value={note}
              onChange={setNote}
              maxLength={2000}
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" pending={pending}>
                {editing ? 'Save meal' : 'Add to plan'}
              </Button>
              <Button type="button" variant="secondary" onClick={requestClose}>
                Cancel
              </Button>
            </div>
          </form>
        </FormMarkerProvider>
      )}
    </Sheet>
  );
}
