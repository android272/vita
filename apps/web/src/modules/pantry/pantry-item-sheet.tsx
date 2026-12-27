import {
  isAbortError,
  type ApiClient,
  type FoodRecord,
  type PantryDomain,
  type PantryItemCreateInput,
  type PantryItemResponse,
} from '@vita/core';
import { Button, Form, Input, Select, Sheet } from '@vita/ui';
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import {
  categoryChoices,
  categoryLabel,
  nonNegativeQuantity,
  optionalDate,
  positiveQuantity,
  unitChoices,
  type LocationDepth,
} from './pantry-display';

export function PantryItemSheet({
  client,
  open,
  item,
  locations,
  onClose,
  onSaved,
}: {
  client: ApiClient;
  open: boolean;
  item: PantryItemResponse | null;
  locations: readonly LocationDepth[];
  onClose: () => void;
  onSaved: (message: string) => void;
}): ReactElement {
  const editing = item !== null;
  const [name, setName] = useState(item?.name ?? '');
  const [foodId, setFoodId] = useState<string | null>(item?.foodId ?? null);
  const [linkedName, setLinkedName] = useState<string | null>(
    item?.foodId === null || item === null ? null : item.name,
  );
  const [locationId, setLocationId] = useState(
    item?.locationId ?? locations[0]?.location.id ?? '',
  );
  const [quantity, setQuantity] = useState(item?.quantity ?? '');
  const [unit, setUnit] = useState(item?.unit ?? 'each');
  const [expiresAt, setExpiresAt] = useState(item?.expiresAt ?? '');
  const [threshold, setThreshold] = useState(item?.lowStockThreshold ?? '');
  const [category, setCategory] = useState<PantryDomain>(
    item?.categories[0] ?? 'food',
  );
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    quantity?: string;
    expiresAt?: string;
    threshold?: string;
    locationId?: string;
  }>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [lookup, setLookup] = useState<{ q: string; attempt: number } | null>(
    null,
  );
  const [matches, setMatches] = useState<FoodRecord[] | null>(null);
  const [lookupError, setLookupError] = useState<string | undefined>(undefined);

  const dirty =
    name !== (item?.name ?? '') ||
    foodId !== (item?.foodId ?? null) ||
    locationId !== (item?.locationId ?? locations[0]?.location.id ?? '') ||
    quantity !== (item?.quantity ?? '') ||
    unit !== (item?.unit ?? 'each') ||
    expiresAt !== (item?.expiresAt ?? '') ||
    threshold !== (item?.lowStockThreshold ?? '') ||
    category !== (item?.categories[0] ?? 'food');

  useEffect(() => {
    if (lookup === null) {
      return;
    }
    const controller = new AbortController();
    void client
      .searchFoods({ q: lookup.q, limit: 8 }, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setMatches(page.foods);
          setLookupError(undefined);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setMatches(null);
        setLookupError(apiErrorMessage(error, 'Could not search foods.'));
      });
    return () => {
      controller.abort();
    };
  }, [client, lookup]);

  function requestClose(): void {
    if (!dirty) {
      onClose();
      return;
    }
    setConfirming((current) => !current);
  }

  function changeName(value: string): void {
    setName(value);
    if (linkedName !== null && value !== linkedName) {
      setFoodId(null);
      setLinkedName(null);
    }
    setFieldErrors((current) => ({ ...current, name: undefined }));
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const errors: typeof fieldErrors = {};
    const trimmedName = name.trim().replace(/\s+/g, ' ');
    if (trimmedName === '') {
      errors.name = 'Name is required.';
    }
    const parsedQuantity = positiveQuantity(quantity);
    if (parsedQuantity === null) {
      errors.quantity =
        'Quantity must be a positive number with up to 6 decimal places.';
    }
    const parsedDate = optionalDate(expiresAt);
    if (parsedDate === undefined) {
      errors.expiresAt = 'Expiry must be a YYYY-MM-DD date.';
    }
    const parsedThreshold =
      threshold.trim() === '' ? null : nonNegativeQuantity(threshold);
    if (threshold.trim() !== '' && parsedThreshold === null) {
      errors.threshold =
        'Low-stock threshold must be zero or a positive number.';
    }
    if (locationId === '') {
      errors.locationId = 'Choose a storage location.';
    }
    setFieldErrors(errors);
    if (
      trimmedName === '' ||
      parsedQuantity === null ||
      parsedDate === undefined ||
      (threshold.trim() !== '' && parsedThreshold === null) ||
      locationId === ''
    ) {
      return;
    }
    const body: PantryItemCreateInput = {
      locationId,
      name: trimmedName,
      quantity: parsedQuantity,
      unit,
      foodId,
      expiresAt: parsedDate,
      lowStockThreshold: parsedThreshold,
      categories: [category],
    };
    setPending(true);
    setFormError(undefined);
    try {
      if (item === null) {
        await client.createPantryItem(body);
      } else {
        await client.updatePantryItem(item.id, body);
      }
      onSaved(
        item === null ? `Added ${trimmedName}.` : `Saved ${trimmedName}.`,
      );
    } catch (error: unknown) {
      setFormError(apiErrorMessage(error, 'Could not save this pantry item.'));
    } finally {
      setPending(false);
    }
  }

  const locationOptions = locations.map((row) => ({
    value: row.location.id,
    label: `${'· '.repeat(row.depth)}${row.location.name}`,
  }));

  return (
    <Sheet
      open={open}
      title={editing ? `Edit ${item.name}` : 'Add pantry item'}
      description="Search the catalog or type a name. The same item can be stored in more than one location."
      error={formError}
      onClose={requestClose}
    >
      {confirming ? (
        <div className="flex flex-col gap-3">
          <p>Discard unsaved changes to this item?</p>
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
        <Form
          markerMode="optional"
          className="flex flex-col gap-4"
          onSubmit={(event) => void save(event)}
        >
          <Input
            id="pantry-item-name"
            label="Name"
            value={name}
            required
            error={fieldErrors.name}
            onChange={changeName}
            maxLength={200}
          />
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                const q = name.trim();
                if (q === '') {
                  setFieldErrors((current) => ({
                    ...current,
                    name: 'Type a name to search the catalog.',
                  }));
                  return;
                }
                setLookup((current) => ({
                  q,
                  attempt: (current?.attempt ?? 0) + 1,
                }));
              }}
            >
              Search catalog
            </Button>
            {lookupError === undefined ? null : (
              <p role="alert">{lookupError}</p>
            )}
            {linkedName === null ? null : (
              <p role="status">Linked to catalog food {linkedName}.</p>
            )}
            {matches === null ? null : matches.length === 0 ? (
              <p role="status">
                No catalog foods match this name. You can still save it as typed
                text.
              </p>
            ) : (
              <ul aria-label="Catalog matches" className="flex flex-col gap-2">
                {matches.map((food) => (
                  <li key={food.id}>
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      onClick={() => {
                        setName(food.name);
                        setFoodId(food.id);
                        setLinkedName(food.name);
                        setFieldErrors((current) => ({
                          ...current,
                          name: undefined,
                        }));
                      }}
                    >
                      Use {food.name}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {foodId === null ? null : (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setFoodId(null);
                  setLinkedName(null);
                }}
              >
                Use typed name instead
              </Button>
            )}
          </div>
          <Select
            id="pantry-item-location"
            label="Storage location"
            value={locationId}
            options={locationOptions}
            required
            error={fieldErrors.locationId}
            onChange={(value) => {
              setLocationId(value);
              setFieldErrors((current) => ({
                ...current,
                locationId: undefined,
              }));
            }}
          />
          <Input
            id="pantry-item-quantity"
            label="Quantity"
            value={quantity}
            required
            inputMode="decimal"
            error={fieldErrors.quantity}
            onChange={(value) => {
              setQuantity(value);
              setFieldErrors((current) => ({
                ...current,
                quantity: undefined,
              }));
            }}
          />
          <Select
            id="pantry-item-unit"
            label="Unit"
            value={unit}
            options={unitChoices()}
            required
            onChange={setUnit}
          />
          <Input
            id="pantry-item-expiry"
            label="Expiry date"
            description="Optional. Use YYYY-MM-DD."
            value={expiresAt}
            error={fieldErrors.expiresAt}
            placeholder="YYYY-MM-DD"
            onChange={(value) => {
              setExpiresAt(value);
              setFieldErrors((current) => ({
                ...current,
                expiresAt: undefined,
              }));
            }}
          />
          <Input
            id="pantry-item-threshold"
            label="Low-stock threshold"
            description="Optional. Leave blank when this spot has no minimum."
            value={threshold}
            inputMode="decimal"
            error={fieldErrors.threshold}
            onChange={(value) => {
              setThreshold(value);
              setFieldErrors((current) => ({
                ...current,
                threshold: undefined,
              }));
            }}
          />
          <Select
            id="pantry-item-category"
            label="Category tag"
            value={category}
            options={categoryChoices().filter(
              (choice) => choice.value !== 'all',
            )}
            required
            onChange={(value) => {
              setCategory(value as PantryDomain);
            }}
          />
          <p className="text-sm text-muted">
            Category: {categoryLabel(category)}. Food is the kitchen default.
          </p>
          <Button type="submit" pending={pending}>
            Save item
          </Button>
        </Form>
      )}
    </Sheet>
  );
}
