'use client';

import type {
  ApiClient,
  MealPlanEntryResponse,
  MealSlotResponse,
} from '@vita/core';
import { isAbortError } from '@vita/core';
import { Button, Dialog, Form, Select } from '@vita/ui';
import { useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import { entryLabel, formatDayLabel, weekDates } from './meal-plan-display';

export function MealPlanMoveDialog({
  client,
  entry,
  weekStart,
  slots,
  onClose,
  onMoved,
}: {
  client: ApiClient;
  entry: MealPlanEntryResponse | null;
  weekStart: string;
  slots: readonly MealSlotResponse[];
  onClose: () => void;
  onMoved: (message: string) => void;
}): ReactElement | null {
  const [date, setDate] = useState(entry?.date ?? weekStart);
  const [slotId, setSlotId] = useState(entry?.slotId ?? slots[0]?.id ?? '');
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  if (entry === null) {
    return null;
  }

  async function move(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (entry === null) {
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await client.moveMealPlanEntry(entry.id, { date, slotId });
      onMoved(`Moved ${entryLabel(entry)} to ${formatDayLabel(date)}.`);
    } catch (caught: unknown) {
      if (!isAbortError(caught)) {
        setError(apiErrorMessage(caught, 'Could not move this meal.'));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      title="Move meal"
      description={`Move ${entryLabel(entry)} to another day or slot.`}
      onClose={onClose}
      error={error}
    >
      <Form
        markerMode="none"
        className="flex flex-col gap-4"
        onSubmit={(event) => void move(event)}
      >
        <Select
          id="meal-plan-move-date"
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
          id="meal-plan-move-slot"
          label="Meal slot"
          value={slotId}
          required
          options={slots.map((slot) => ({
            value: slot.id,
            label: slot.name,
          }))}
          onChange={setSlotId}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" pending={pending}>
            Move meal
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </Form>
    </Dialog>
  );
}
