'use client';

import {
  isShoppingVisibility,
  type ApiClient,
  type HouseholdMemberSummary,
  type ShoppingItemResponse,
  type ShoppingVisibility,
} from '@vita/core';
import { Button, Checkbox, Form, Input, Select, Sheet } from '@vita/ui';
import { useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import { unitChoices, visibilityChoices } from './shopping-display';

export function ShoppingItemSheet({
  client,
  item,
  members,
  onClose,
  onSaved,
}: {
  client: ApiClient;
  item: ShoppingItemResponse;
  members: readonly HouseholdMemberSummary[];
  onClose: () => void;
  onSaved: (message: string) => void;
}): ReactElement {
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(item.quantity ?? '');
  const [unit, setUnit] = useState(item.unit ?? '');
  const [store, setStore] = useState(item.store ?? '');
  const [category, setCategory] = useState(item.category ?? '');
  const [visibility, setVisibility] = useState<ShoppingVisibility>(
    item.visibility,
  );
  const [visibleUserIds, setVisibleUserIds] = useState<string[]>([
    ...item.visibleUserIds,
  ]);
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      await client.updateShoppingItem(item.id, {
        name,
        quantity: quantity.trim() === '' ? null : quantity.trim(),
        unit: unit === '' ? null : unit,
        store: store.trim() === '' ? null : store.trim(),
        category: category.trim() === '' ? null : category.trim(),
        visibility,
        visibleUserIds:
          visibility === 'SELECTED_USERS' ? visibleUserIds : undefined,
      });
      onSaved(`Saved ${name.trim()}.`);
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, 'Could not save that item.'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet
      open
      title={`Edit ${item.name}`}
      description="Store, category, and visibility stay optional."
      error={error}
      onClose={onClose}
    >
      <Form
        markerMode="optional"
        className="flex flex-col gap-4"
        onSubmit={(event) => void submit(event)}
      >
        <Input
          id="shopping-edit-name"
          label="Name"
          value={name}
          onChange={setName}
          required
        />
        <Input
          id="shopping-edit-quantity"
          label="Quantity"
          value={quantity}
          onChange={setQuantity}
        />
        <Select
          id="shopping-edit-unit"
          label="Unit"
          value={unit}
          options={unitChoices()}
          onChange={setUnit}
        />
        <Input
          id="shopping-edit-store"
          label="Preferred store"
          value={store}
          onChange={setStore}
          description="The household remembers this store for later adds of the same item."
        />
        <Input
          id="shopping-edit-category"
          label="Category"
          value={category}
          onChange={setCategory}
        />
        <Select
          id="shopping-edit-visibility"
          label="Visibility"
          value={visibility}
          required
          options={visibilityChoices()}
          onChange={(value) => {
            if (isShoppingVisibility(value)) {
              setVisibility(value);
            }
          }}
        />
        {visibility === 'SELECTED_USERS' ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-base font-medium">Household members</legend>
            {members.length === 0 ? (
              <p className="text-muted">
                No household members are available to pick.
              </p>
            ) : (
              members.map((member) => (
                <Checkbox
                  key={member.id}
                  id={`shopping-edit-member-${member.id}`}
                  label={member.displayName}
                  checked={visibleUserIds.includes(member.id)}
                  onChange={(checked) => {
                    setVisibleUserIds((current) =>
                      checked
                        ? [...current, member.id]
                        : current.filter((id) => id !== member.id),
                    );
                  }}
                />
              ))
            )}
          </fieldset>
        ) : null}
        <Button type="submit" pending={pending} className="w-full">
          Save item
        </Button>
      </Form>
    </Sheet>
  );
}
