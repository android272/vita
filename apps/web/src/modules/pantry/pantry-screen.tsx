'use client';

import {
  isAbortError,
  type ModuleSummary,
  type PantryItemListResponse,
  type PantryItemResponse,
  type PantryLocationListResponse,
  type PantryRollupResponse,
} from '@vita/core';
import {
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Tabs,
} from '@vita/ui';
import { Archive, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import { PantryConsumeDialog } from './pantry-consume-dialog';
import {
  categoryChoices,
  defaultFilters,
  filterItems,
  filterRollups,
  filtersFromWorkspace,
  filtersToWorkspace,
  flattenLocations,
  locationScope,
  utcToday,
  visibleLocations,
  type PantryFilters,
  type PantryView,
} from './pantry-display';
import { PantryItemSheet } from './pantry-item-sheet';
import { HouseholdStock, LocationStock } from './pantry-items';
import { PantryLocationSheet } from './pantry-location-sheet';

interface PantryPage {
  key: string;
  locations?: PantryLocationListResponse;
  items?: PantryItemListResponse;
  error?: string;
}

type ItemPanel =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'edit'; item: PantryItemResponse };

export function PantryScreen({
  module,
}: {
  module: ModuleSummary;
}): ReactElement {
  usePageTitle(module.name);
  const { client } = useModules();
  const workspace = useModuleWorkspace(module.id);
  const [draft, setDraft] = useState<PantryFilters>(defaultFilters);
  const [applied, setApplied] = useState<PantryFilters | null>(null);
  const [page, setPage] = useState<PantryPage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [itemPanel, setItemPanel] = useState<ItemPanel>({ kind: 'closed' });
  const [locationsOpen, setLocationsOpen] = useState(false);
  const [consumeItem, setConsumeItem] = useState<PantryItemResponse | null>(
    null,
  );
  const [consumeRollup, setConsumeRollup] =
    useState<PantryRollupResponse | null>(null);
  const [deleteItem, setDeleteItem] = useState<PantryItemResponse | null>(null);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [deletePending, setDeletePending] = useState(false);
  const today = utcToday();
  const workspaceReady =
    workspace.phase === 'ready' || workspace.phase === 'landing';

  if (applied === null && workspaceReady) {
    const restored = filtersFromWorkspace(workspace.state?.filters ?? {});
    setDraft(restored);
    setApplied(restored);
  }

  const category = applied?.category ?? null;
  const requestKey = category === null ? null : `${category}:${attempt}`;

  useEffect(() => {
    if (client === null || category === null || requestKey === null) {
      return;
    }
    const controller = new AbortController();
    const key = requestKey;
    void Promise.all([
      client.listPantryLocations(controller.signal),
      client.listPantryItems({ category }, controller.signal),
    ]).then(
      ([locations, items]) => {
        if (!controller.signal.aborted) {
          setPage({ key, locations, items });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setPage({
          key,
          error: apiErrorMessage(error, 'Could not load the pantry.'),
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [category, client, requestKey]);

  const current = page !== null && page.key === requestKey ? page : null;
  const rows =
    current?.locations === undefined
      ? []
      : flattenLocations(current.locations.tree);
  const loadedItems = current?.items?.items ?? [];
  const loadedRollups = current?.items?.rollups ?? [];
  const active = applied ?? defaultFilters();
  const locationRecords = rows.map((row) => row.location);
  const shownItems =
    current?.items === undefined
      ? []
      : filterItems(loadedItems, loadedRollups, active, locationRecords, today);
  const shownRollups =
    current?.items === undefined
      ? []
      : filterRollups(
          loadedRollups,
          loadedItems,
          active,
          locationRecords,
          today,
        );
  const filtering =
    active.q.trim() !== '' || active.locationId !== '' || active.attention;
  const locationRows = visibleLocations(
    rows,
    shownItems,
    locationScope(locationRecords, active.locationId),
    filtering,
  );

  if (client === null) {
    return (
      <ErrorState
        title="Pantry is unavailable"
        message="The pantry could not reach the Vita API."
      />
    );
  }

  if (applied === null && workspace.phase === 'loading') {
    return <LoadingState label="Restoring Pantry" />;
  }
  if (applied === null && workspace.phase === 'error') {
    return (
      <ErrorState
        title="Could not restore Pantry"
        message={workspace.error ?? 'Try again.'}
      />
    );
  }

  function persist(next: PantryFilters): void {
    if (workspace.phase !== 'ready' && workspace.phase !== 'landing') {
      return;
    }
    void workspace
      .save({
        schemaVersion: 1,
        destination: '/pantry',
        selectedRecordId: null,
        tabs: [],
        filters: filtersToWorkspace(next),
        sort: null,
        scroll: workspace.state?.scroll ?? null,
      })
      .catch((error: unknown) => {
        setNotice(
          apiErrorMessage(error, 'Could not remember these pantry filters.'),
        );
      });
  }

  function applyFilters(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (applied === null) {
      return;
    }
    const next: PantryFilters = {
      ...draft,
      q: draft.q.trim(),
      view: applied.view,
    };
    setDraft(next);
    setApplied(next);
    setNotice(null);
    persist(next);
  }

  function setView(view: PantryView): void {
    if (applied === null) {
      return;
    }
    const next = { ...applied, view };
    setDraft(next);
    setApplied(next);
    persist(next);
  }

  function reload(message: string): void {
    setNotice(message);
    setAttempt((value) => value + 1);
    setItemPanel({ kind: 'closed' });
    setConsumeItem(null);
    setConsumeRollup(null);
    setDeleteItem(null);
    setLocationsOpen(false);
  }

  const locationOptions = [
    { value: '', label: 'All locations' },
    ...rows.map((row) => ({
      value: row.location.id,
      label: `${'· '.repeat(row.depth)}${row.location.name}`,
    })),
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        title={module.name}
        description={module.description}
        actions={
          <>
            <Button
              type="button"
              onClick={() => {
                setLocationsOpen(false);
                setConsumeItem(null);
                setConsumeRollup(null);
                setDeleteItem(null);
                setItemPanel({ kind: 'create' });
                setNotice(null);
              }}
            >
              <Icon icon={Plus} size={20} />
              Add item
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setItemPanel({ kind: 'closed' });
                setConsumeItem(null);
                setConsumeRollup(null);
                setDeleteItem(null);
                setLocationsOpen(true);
                setNotice(null);
              }}
            >
              <Icon icon={Archive} size={20} />
              Manage locations
            </Button>
          </>
        }
      />
      {notice === null ? null : <p role="status">{notice}</p>}
      <form
        aria-label="Pantry filters"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        onSubmit={applyFilters}
      >
        <Input
          id="pantry-search"
          label="Search"
          type="search"
          value={draft.q}
          onChange={(value) => {
            setDraft((current) => ({ ...current, q: value }));
          }}
        />
        <Select
          id="pantry-location-filter"
          label="Location"
          value={draft.locationId}
          options={locationOptions}
          onChange={(value) => {
            setDraft((current) => ({ ...current, locationId: value }));
          }}
        />
        <Select
          id="pantry-category-filter"
          label="Category"
          value={draft.category}
          options={categoryChoices()}
          onChange={(value) => {
            setDraft((current) => ({
              ...current,
              category: value as PantryFilters['category'],
            }));
          }}
        />
        <Checkbox
          id="pantry-attention"
          label="Low stock or expiring soon"
          checked={draft.attention}
          onChange={(checked) => {
            setDraft((current) => ({ ...current, attention: checked }));
          }}
        />
        <div className="sm:col-span-2">
          <Button type="submit" className="w-full sm:w-auto">
            Apply filters
          </Button>
        </div>
      </form>
      <section aria-label="Pantry stock" aria-busy={current === null}>
        {current === null ? <LoadingState label="Loading pantry" /> : null}
        {current?.error !== undefined ? (
          <ErrorState
            title="Could not load the pantry"
            message={current.error}
            onRetry={() => {
              setAttempt((value) => value + 1);
            }}
          />
        ) : null}
        {current?.items !== undefined &&
        shownItems.length === 0 &&
        (filtering || rows.length === 0) ? (
          <EmptyState
            title={
              filtering ? 'No matching items' : 'Nothing in the pantry yet'
            }
            message={
              filtering
                ? 'Nothing matches this search, location, or stock filter.'
                : 'Add an item to start tracking what is on hand.'
            }
          />
        ) : null}
        {current?.items !== undefined &&
        (shownItems.length > 0 || (!filtering && rows.length > 0)) ? (
          <Tabs
            label="Pantry view"
            value={active.view}
            onChange={(id) => {
              if (id === 'location' || id === 'household') {
                setView(id);
              }
            }}
            tabs={[
              {
                id: 'location',
                label: 'By location',
                children: (
                  <LocationStock
                    rows={locationRows}
                    items={shownItems}
                    rollups={loadedRollups}
                    today={today}
                    actions={{
                      onConsume: setConsumeItem,
                      onEdit: (item) => {
                        setItemPanel({ kind: 'edit', item });
                      },
                      onDelete: (item) => {
                        setDeleteError(undefined);
                        setDeleteItem(item);
                      },
                    }}
                  />
                ),
              },
              {
                id: 'household',
                label: 'Household',
                children: (
                  <HouseholdStock
                    rollups={shownRollups}
                    items={loadedItems}
                    today={today}
                    onConsumeGroup={setConsumeRollup}
                    actions={{
                      onConsume: setConsumeItem,
                      onEdit: (item) => {
                        setItemPanel({ kind: 'edit', item });
                      },
                      onDelete: (item) => {
                        setDeleteError(undefined);
                        setDeleteItem(item);
                      },
                    }}
                  />
                ),
              },
            ]}
          />
        ) : null}
      </section>
      {itemPanel.kind === 'closed' ? null : (
        <PantryItemSheet
          key={itemPanel.kind === 'edit' ? itemPanel.item.id : 'create'}
          client={client}
          open
          item={itemPanel.kind === 'edit' ? itemPanel.item : null}
          locations={rows}
          onClose={() => {
            setItemPanel({ kind: 'closed' });
          }}
          onSaved={reload}
        />
      )}
      <PantryLocationSheet
        client={client}
        open={locationsOpen}
        rows={rows}
        onClose={() => {
          setLocationsOpen(false);
        }}
        onChanged={reload}
      />
      {consumeItem === null && consumeRollup === null ? null : (
        <PantryConsumeDialog
          key={consumeItem?.id ?? consumeRollup?.groupKey ?? 'consume'}
          client={client}
          item={consumeItem}
          rollup={consumeRollup}
          onClose={() => {
            setConsumeItem(null);
            setConsumeRollup(null);
          }}
          onConsumed={reload}
        />
      )}
      {deleteItem === null ? null : (
        <DeleteDialog
          item={deleteItem}
          error={deleteError}
          pending={deletePending}
          onClose={() => {
            if (!deletePending) {
              setDeleteItem(null);
            }
          }}
          onConfirm={() => {
            const removing = deleteItem;
            setDeletePending(true);
            setDeleteError(undefined);
            void client
              .deletePantryItem(removing.id)
              .then(() => {
                reload(`Removed ${removing.name}.`);
              })
              .catch((error: unknown) => {
                setDeleteError(
                  apiErrorMessage(error, 'Could not remove that item.'),
                );
              })
              .finally(() => {
                setDeletePending(false);
              });
          }}
        />
      )}
    </div>
  );
}

function DeleteDialog({
  item,
  error,
  pending,
  onClose,
  onConfirm,
}: {
  item: PantryItemResponse;
  error: string | undefined;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}): ReactElement {
  return (
    <Dialog
      open
      title={`Remove ${item.name}`}
      description={`Remove ${item.name} from ${item.locationName}. This does not change stock in other locations.`}
      error={error}
      onClose={onClose}
      actions={
        <Button
          type="button"
          variant="danger"
          pending={pending}
          onClick={onConfirm}
        >
          Remove {item.name}
        </Button>
      }
    />
  );
}
