'use client';

import type { ApiClient, MealSlotResponse } from '@vita/core';
import { isAbortError } from '@vita/core';
import { Button, Form, Input, Sheet } from '@vita/ui';
import { useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import { sortedSlots } from './meal-plan-display';

export function MealPlanSlotsSheet({
  client,
  open,
  slots,
  onClose,
  onChanged,
}: {
  client: ApiClient;
  open: boolean;
  slots: readonly MealSlotResponse[];
  onClose: () => void;
  onChanged: (message: string) => void;
}): ReactElement {
  const [name, setName] = useState('');
  const [renameId, setRenameId] = useState<string | null>(null);
  const [rename, setRename] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  async function addSlot(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === '') {
      setError('Enter a slot name.');
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await client.createMealSlot({ name: trimmed });
      setName('');
      onChanged(`Added the ${trimmed} slot.`);
    } catch (caught: unknown) {
      if (!isAbortError(caught)) {
        setError(apiErrorMessage(caught, 'Could not add that meal slot.'));
      }
    } finally {
      setPending(false);
    }
  }

  async function saveRename(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (renameId === null) {
      return;
    }
    const trimmed = rename.trim();
    if (trimmed === '') {
      setError('Enter a slot name.');
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await client.updateMealSlot(renameId, { name: trimmed });
      setRenameId(null);
      setRename('');
      onChanged(`Renamed the slot to ${trimmed}.`);
    } catch (caught: unknown) {
      if (!isAbortError(caught)) {
        setError(apiErrorMessage(caught, 'Could not rename that meal slot.'));
      }
    } finally {
      setPending(false);
    }
  }

  async function removeSlot(slot: MealSlotResponse): Promise<void> {
    setPending(true);
    setError(undefined);
    try {
      await client.deleteMealSlot(slot.id);
      onChanged(`Removed the ${slot.name} slot.`);
    } catch (caught: unknown) {
      if (!isAbortError(caught)) {
        setError(apiErrorMessage(caught, 'Could not remove that meal slot.'));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet
      open={open}
      title="Meal slots"
      description="Slots appear on every day of the week. A slot that still has meals cannot be removed."
      onClose={onClose}
      error={error}
    >
      <ul className="flex flex-col gap-3">
        {sortedSlots(slots).map((slot) => (
          <li
            key={slot.id}
            className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3"
          >
            {renameId === slot.id ? (
              <Form
                markerMode="none"
                className="flex flex-col gap-2"
                onSubmit={(event) => void saveRename(event)}
              >
                <Input
                  id={`meal-slot-rename-${slot.id}`}
                  label={`Rename ${slot.name}`}
                  value={rename}
                  required
                  onChange={setRename}
                  maxLength={80}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" pending={pending}>
                    Save name
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setRenameId(null);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </Form>
            ) : (
              <>
                <p className="font-medium">{slot.name}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setRenameId(slot.id);
                      setRename(slot.name);
                    }}
                  >
                    Rename {slot.name}
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    pending={pending}
                    onClick={() => {
                      void removeSlot(slot);
                    }}
                  >
                    Remove {slot.name}
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <Form
        markerMode="none"
        className="mt-4 flex flex-col gap-3"
        onSubmit={(event) => void addSlot(event)}
      >
        <Input
          id="meal-slot-name"
          label="New slot name"
          value={name}
          required
          onChange={setName}
          maxLength={80}
        />
        <Button type="submit" pending={pending}>
          Add slot
        </Button>
      </Form>
    </Sheet>
  );
}
