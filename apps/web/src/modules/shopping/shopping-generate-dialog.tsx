'use client';

import type { ApiClient, ShoppingListResponse } from '@vita/core';
import { Button, Dialog, Form, Input, Select, Switch } from '@vita/ui';
import { useId, useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import { addUtcDays, utcToday } from './shopping-display';

export function ShoppingGenerateDialog({
  client,
  lists,
  selectedListId,
  mealPlanningEnabled,
  pantryEnabled,
  onClose,
  onGenerated,
}: {
  client: ApiClient;
  lists: readonly ShoppingListResponse[];
  selectedListId: string;
  mealPlanningEnabled: boolean;
  pantryEnabled: boolean;
  onClose: () => void;
  onGenerated: (message: string, listId: string) => void;
}): ReactElement {
  const today = utcToday();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addUtcDays(today, 6));
  const [listId, setListId] = useState(selectedListId);
  const [subtractPantry, setSubtractPantry] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const formId = useId();

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!mealPlanningEnabled) {
      setError('Meal planning is turned off, so a list cannot be generated.');
      return;
    }
    if (subtractPantry && !pantryEnabled) {
      setError('Pantry is turned off, so pantry stock cannot be subtracted.');
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const result = await client.generateShoppingListFromMealPlan({
        listId,
        start,
        end,
        subtractPantry,
      });
      const listName =
        lists.find((list) => list.id === result.listId)?.name ?? 'this list';
      onGenerated(
        result.created
          ? `Added ${result.items.length} ${result.items.length === 1 ? 'item' : 'items'} from the meal plan to ${listName}.`
          : `${listName} already has items generated for that date range.`,
        result.listId,
      );
    } catch (caught: unknown) {
      setError(
        apiErrorMessage(caught, 'Could not generate the shopping list.'),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      title="Generate from meal plan"
      description="Choose the dates, the list, and whether to subtract pantry stock."
      error={error}
      onClose={onClose}
      actions={
        mealPlanningEnabled ? (
          <Button type="submit" form={formId} pending={pending}>
            Generate list
          </Button>
        ) : undefined
      }
    >
      {mealPlanningEnabled ? (
        <Form
          id={formId}
          markerMode="optional"
          className="flex flex-col gap-4"
          onSubmit={(event) => void submit(event)}
        >
          <Input
            id="shopping-generate-start"
            label="Start"
            value={start}
            onChange={setStart}
            description="YYYY-MM-DD"
            required
          />
          <Input
            id="shopping-generate-end"
            label="End"
            value={end}
            onChange={setEnd}
            description="YYYY-MM-DD"
            required
          />
          <Select
            id="shopping-generate-list"
            label="Shopping list"
            value={listId}
            required
            options={lists.map((list) => ({
              value: list.id,
              label: list.name,
            }))}
            onChange={setListId}
          />
          <Switch
            id="shopping-generate-pantry"
            label="Subtract pantry stock"
            checked={subtractPantry}
            disabled={!pantryEnabled}
            description={
              pantryEnabled
                ? 'Leave items already on hand off the list.'
                : 'Pantry is turned off, so stock cannot be subtracted.'
            }
            onChange={setSubtractPantry}
          />
        </Form>
      ) : (
        <p>
          Meal planning is turned off, so a shopping list cannot be generated
          from meals.
        </p>
      )}
    </Dialog>
  );
}
