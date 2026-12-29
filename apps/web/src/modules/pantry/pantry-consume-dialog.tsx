import type {
  ApiClient,
  PantryItemResponse,
  PantryRollupResponse,
} from '@vita/core';
import { Button, Dialog, Form, Input, Select } from '@vita/ui';
import { useId, useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import { formatStock, positiveQuantity, unitChoices } from './pantry-display';

export function PantryConsumeDialog({
  client,
  item,
  rollup,
  onClose,
  onConsumed,
}: {
  client: ApiClient;
  item: PantryItemResponse | null;
  rollup: PantryRollupResponse | null;
  onClose: () => void;
  onConsumed: (message: string) => void;
}): ReactElement | null {
  const open = item !== null || rollup !== null;
  const name = item?.name ?? rollup?.name ?? '';
  const defaultUnit =
    item?.unit ?? rollup?.unit ?? rollup?.locations[0]?.unit ?? 'each';
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState(defaultUnit);
  const [error, setError] = useState<string | undefined>(undefined);
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const formId = useId();

  if (!open) {
    return null;
  }

  async function consume(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = positiveQuantity(quantity);
    if (parsed === null) {
      setFieldError(
        'Quantity must be a positive number with up to 6 decimal places.',
      );
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      if (item !== null) {
        await client.consumePantryItem(item.id, { quantity: parsed, unit });
      } else if (rollup !== null) {
        await client.consumePantry(
          rollup.foodId === null
            ? { quantity: parsed, unit, name: rollup.name }
            : { quantity: parsed, unit, foodId: rollup.foodId },
        );
      }
      onConsumed(`Consumed ${formatStock(parsed, unit)} of ${name}.`);
    } catch (caught: unknown) {
      setError(
        apiErrorMessage(
          caught,
          'Could not consume that amount. Check the unit and the stock on hand.',
        ),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      title={`Consume ${name}`}
      description={
        item === null
          ? 'This draws from every location that holds this item, in pantry order.'
          : `This draws from ${item.locationName} only. A unit that does not convert, or more than is in stock, is rejected.`
      }
      error={error}
      onClose={onClose}
      actions={
        <Button type="submit" form={formId} pending={pending}>
          Consume
        </Button>
      }
    >
      <Form
        id={formId}
        markerMode="none"
        className="flex flex-col gap-4"
        onSubmit={(event) => void consume(event)}
      >
        <Input
          id="pantry-consume-quantity"
          label="Quantity to consume"
          value={quantity}
          required
          inputMode="decimal"
          error={fieldError}
          onChange={(value) => {
            setQuantity(value);
            setFieldError(undefined);
            setError(undefined);
          }}
        />
        <Select
          id="pantry-consume-unit"
          label="Consume unit"
          value={unit}
          options={unitChoices()}
          required
          onChange={(value) => {
            setUnit(value);
            setError(undefined);
          }}
        />
      </Form>
    </Dialog>
  );
}
