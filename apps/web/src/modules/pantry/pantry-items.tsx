import type { PantryItemResponse, PantryRollupResponse } from '@vita/core';
import { Button, Card, Icon } from '@vita/ui';
import { CircleAlert, Clock, TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import {
  expiryState,
  formatStock,
  isLowStock,
  rollupByGroup,
  type LocationDepth,
} from './pantry-display';

export interface ItemActions {
  onConsume: (item: PantryItemResponse) => void;
  onEdit: (item: PantryItemResponse) => void;
  onDelete: (item: PantryItemResponse) => void;
}

export function LocationStock({
  rows,
  items,
  rollups,
  today,
  actions,
}: {
  rows: readonly LocationDepth[];
  items: readonly PantryItemResponse[];
  rollups: readonly PantryRollupResponse[];
  today: string;
  actions: ItemActions;
}): ReactElement {
  const groups = rollupByGroup(rollups);
  if (rows.length === 0) {
    return (
      <p role="status" className="text-muted">
        Nothing matches these filters.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {rows.map((row) => {
        const stored = items.filter(
          (item) => item.locationId === row.location.id,
        );
        return (
          <div
            key={row.location.id}
            style={{ marginInlineStart: `${row.depth}rem` }}
          >
            <Card title={row.location.name}>
              {row.parentName === null ? null : (
                <p className="mb-3 text-sm text-muted">
                  Inside {row.parentName}
                </p>
              )}
              {stored.length === 0 ? (
                <p className="text-muted">No items in this location.</p>
              ) : (
                <ul
                  className="flex flex-col gap-4"
                  aria-label={row.location.name}
                >
                  {stored.map((item) => (
                    <li key={item.id}>
                      <ItemRow
                        item={item}
                        rollup={groups.get(item.groupKey)}
                        today={today}
                        actions={actions}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        );
      })}
    </div>
  );
}

export function HouseholdStock({
  rollups,
  items,
  today,
  onConsumeGroup,
  actions,
}: {
  rollups: readonly PantryRollupResponse[];
  items: readonly PantryItemResponse[];
  today: string;
  onConsumeGroup: (rollup: PantryRollupResponse) => void;
  actions: ItemActions;
}): ReactElement {
  if (rollups.length === 0) {
    return (
      <p role="status" className="text-muted">
        Nothing matches these filters.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {rollups.map((rollup) => {
        const expiring = items.filter(
          (item) =>
            item.groupKey === rollup.groupKey &&
            expiryState(item.expiresAt, today) !== null,
        );
        return (
          <Card key={rollup.groupKey} title={rollup.name}>
            {rollup.compatible &&
            rollup.totalQuantity !== null &&
            rollup.unit !== null ? (
              <p>
                {formatStock(rollup.totalQuantity, rollup.unit)} across
                locations
              </p>
            ) : (
              <p className="flex items-start gap-2 text-warning">
                <Icon icon={TriangleAlert} size={20} />
                <span>Units cannot be combined across locations.</span>
              </p>
            )}
            {rollup.lowStock === true ? <LowStockFlag /> : null}
            {expiring.length === 0 ? null : (
              <ul className="mt-2 flex flex-col gap-1">
                {expiring.map((item) => (
                  <li key={item.id}>
                    <ExpiryFlag item={item} today={today} />
                  </li>
                ))}
              </ul>
            )}
            <ul
              className="mt-3 flex flex-col gap-3"
              aria-label={`${rollup.name} by location`}
            >
              {rollup.locations.map((location) => {
                const item = items.find(
                  (entry) => entry.id === location.itemId,
                );
                return (
                  <li key={location.itemId} className="flex flex-col gap-2">
                    <p>
                      {location.locationName}:{' '}
                      {formatStock(location.quantity, location.unit)}
                    </p>
                    {item === undefined ? null : (
                      <ItemActionsRow item={item} actions={actions} />
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="mt-3">
              <Button
                type="button"
                onClick={() => {
                  onConsumeGroup(rollup);
                }}
              >
                Consume {rollup.name} across locations
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function ItemRow({
  item,
  rollup,
  today,
  actions,
}: {
  item: PantryItemResponse;
  rollup: PantryRollupResponse | undefined;
  today: string;
  actions: ItemActions;
}): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-medium text-foreground">{item.name}</p>
      <p>{formatStock(item.quantity, item.unit)}</p>
      <StockFlags item={item} rollup={rollup} today={today} />
      <ItemActionsRow item={item} actions={actions} />
    </div>
  );
}

function ItemActionsRow({
  item,
  actions,
}: {
  item: PantryItemResponse;
  actions: ItemActions;
}): ReactElement {
  const place = `${item.name} in ${item.locationName}`;
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <Button
        type="button"
        variant="secondary"
        className="w-full sm:w-auto"
        onClick={() => {
          actions.onConsume(item);
        }}
      >
        Consume {place}
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="w-full sm:w-auto"
        onClick={() => {
          actions.onEdit(item);
        }}
      >
        Edit {place}
      </Button>
      <Button
        type="button"
        variant="danger"
        className="w-full sm:w-auto"
        onClick={() => {
          actions.onDelete(item);
        }}
      >
        Remove {place}
      </Button>
    </div>
  );
}

function StockFlags({
  item,
  rollup,
  today,
}: {
  item: PantryItemResponse;
  rollup: PantryRollupResponse | undefined;
  today: string;
}): ReactElement | null {
  const low = isLowStock(item, rollup);
  const expiry = expiryState(item.expiresAt, today);
  if (!low && expiry === null) {
    return null;
  }
  return (
    <ul aria-label={`Status for ${item.name}`} className="flex flex-col gap-1">
      {low ? (
        <li>
          <LowStockFlag />
        </li>
      ) : null}
      {expiry === null ? null : (
        <li>
          <ExpiryFlag item={item} today={today} />
        </li>
      )}
    </ul>
  );
}

function LowStockFlag(): ReactElement {
  return (
    <p className="flex items-center gap-2 font-medium text-warning">
      <Icon icon={TriangleAlert} size={16} />
      <span>Low stock</span>
    </p>
  );
}

function ExpiryFlag({
  item,
  today,
}: {
  item: PantryItemResponse;
  today: string;
}): ReactElement | null {
  const state = expiryState(item.expiresAt, today);
  if (state === null || item.expiresAt === null) {
    return null;
  }
  if (state === 'expired') {
    return (
      <p className="flex items-center gap-2 font-medium text-danger">
        <Icon icon={CircleAlert} size={16} />
        <span>
          Expired {item.expiresAt} in {item.locationName}
        </span>
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 font-medium text-warning">
      <Icon icon={Clock} size={16} />
      <span>
        Expiring soon {item.expiresAt} in {item.locationName}
      </span>
    </p>
  );
}
