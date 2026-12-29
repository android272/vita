'use client';

import {
  isAbortError,
  isShoppingVisibility,
  type ApiClient,
  type HouseholdMemberSummary,
  type ModuleSummary,
  type PantryLocationResponse,
  type ShoppingItemResponse,
  type ShoppingListResponse,
  type ShoppingVisibility,
} from '@vita/core';
import {
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  ErrorState,
  Form,
  Icon,
  IconButton,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Switch,
} from '@vita/ui';
import { Lock, Pencil, Plus, Users } from 'lucide-react';
import {
  useEffect,
  useId,
  useState,
  type FormEvent,
  type ReactElement,
} from 'react';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import { ShoppingGenerateDialog } from './shopping-generate-dialog';
import {
  defaultView,
  groupShoppingItems,
  learnedStoreForName,
  SHOPPING_ROUTE,
  sortShoppingItems,
  sourceModuleLabel,
  uniqueStores,
  unitChoices,
  viewFromWorkspace,
  viewToWorkspace,
  visibilityChoices,
  type ShoppingGroupView,
  type ShoppingViewState,
} from './shopping-display';
import { ShoppingItemSheet } from './shopping-item-sheet';

interface ShoppingPage {
  key: string;
  lists?: ShoppingListResponse[];
  items?: ShoppingItemResponse[];
  members?: HouseholdMemberSummary[];
  locations?: PantryLocationResponse[];
  error?: string;
}

type ListDialog =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'rename' }
  | { kind: 'delete' };

export function ShoppingScreen({
  module,
  initialListId,
}: {
  module: ModuleSummary;
  initialListId?: string;
}): ReactElement {
  usePageTitle(module.name);
  const { client, modules } = useModules();
  const workspace = useModuleWorkspace(module.id);
  const [view, setView] = useState<ShoppingViewState>(defaultView);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<ShoppingPage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickQuantity, setQuickQuantity] = useState('');
  const [quickUnit, setQuickUnit] = useState('');
  const [quickStore, setQuickStore] = useState('');
  const [quickCategory, setQuickCategory] = useState('');
  const [quickVisibility, setQuickVisibility] =
    useState<ShoppingVisibility>('HOUSEHOLD');
  const [quickMembers, setQuickMembers] = useState<string[]>([]);
  const [showDetails, setShowDetails] = useState(false);
  const [rememberedStores, setRememberedStores] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [addToPantry, setAddToPantry] = useState(true);
  const [restockLocationId, setRestockLocationId] = useState('');
  const [editing, setEditing] = useState<ShoppingItemResponse | null>(null);
  const [listDialog, setListDialog] = useState<ListDialog>({ kind: 'closed' });
  const [listName, setListName] = useState('');
  const [listError, setListError] = useState<string | undefined>(undefined);
  const [listPending, setListPending] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearPending, setClearPending] = useState(false);
  const [clearError, setClearError] = useState<string | undefined>(undefined);

  const workspaceReady =
    workspace.phase === 'ready' || workspace.phase === 'landing';
  if (!ready && workspaceReady) {
    const restored = viewFromWorkspace(
      workspace.state?.selectedRecordId ?? null,
      workspace.state?.filters ?? {},
    );
    setView({
      ...restored,
      listId: initialListId ?? restored.listId,
    });
    setReady(true);
  }

  const pantryEnabled =
    modules?.some((entry) => entry.id === 'pantry' && entry.enabled) ?? false;
  const mealPlanningEnabled =
    modules?.some((entry) => entry.id === 'meal-planning' && entry.enabled) ??
    false;

  const requestKey = ready ? `${view.listId ?? ''}:${attempt}` : null;

  useEffect(() => {
    if (client === null || requestKey === null) {
      return;
    }
    const controller = new AbortController();
    const key = requestKey;
    void loadShoppingPage(client, view.listId, pantryEnabled, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) {
          setPage({ key, ...loaded });
          if (
            view.listId === null &&
            loaded.lists !== undefined &&
            loaded.lists[0] !== undefined
          ) {
            setView((current) => ({
              ...current,
              listId: loaded.lists?.[0]?.id ?? null,
            }));
          }
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setPage({
          key,
          error: apiErrorMessage(error, 'Could not load shopping lists.'),
        });
      });
    return () => {
      controller.abort();
    };
  }, [client, pantryEnabled, requestKey, view.listId]);

  const current = page !== null && page.key === requestKey ? page : null;
  const lists = current?.lists ?? [];
  const selectedList =
    lists.find((list) => list.id === view.listId) ?? lists[0] ?? null;
  const items = current?.items ?? [];
  const members = current?.members ?? [];
  const locations = current?.locations ?? [];
  const stores = uniqueStores(items);
  const visibleItems = sortShoppingItems(
    view.storeFilter === ''
      ? items
      : items.filter((item) => item.store === view.storeFilter),
  );
  const groups = groupShoppingItems(visibleItems, view.groupView);
  const learnedStore = learnedStoreForName(quickName, items, rememberedStores);

  if (client === null) {
    return (
      <ErrorState
        title="Shopping lists are unavailable"
        message="Shopping lists could not reach the Vita API."
      />
    );
  }
  const api = client;
  if (!ready && workspace.phase === 'loading') {
    return <LoadingState label="Restoring Shopping lists" />;
  }
  if (!ready && workspace.phase === 'error') {
    return (
      <ErrorState
        title="Could not restore Shopping lists"
        message={workspace.error ?? 'Try again.'}
      />
    );
  }

  function persist(next: ShoppingViewState): void {
    if (workspace.phase !== 'ready' && workspace.phase !== 'landing') {
      return;
    }
    const saved = viewToWorkspace(next);
    void workspace
      .save({
        schemaVersion: 1,
        destination:
          next.listId === null
            ? SHOPPING_ROUTE
            : `${SHOPPING_ROUTE}/lists/${next.listId}`,
        selectedRecordId: saved.selectedRecordId,
        tabs: [],
        filters: saved.filters,
        sort: null,
        scroll: workspace.state?.scroll ?? null,
      })
      .catch((error: unknown) => {
        setNotice(
          apiErrorMessage(error, 'Could not remember this shopping list.'),
        );
      });
  }

  function updateView(next: ShoppingViewState): void {
    setView(next);
    persist(next);
  }

  function reload(message: string): void {
    setNotice(message);
    setAttempt((value) => value + 1);
    setEditing(null);
    setListDialog({ kind: 'closed' });
    setGenerateOpen(false);
    setClearOpen(false);
  }

  async function addItem(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (selectedList === null) {
      setNotice('Create a shopping list before adding an item.');
      return;
    }
    const name = quickName.trim();
    if (name === '') {
      setNotice('Type an item name to add it.');
      return;
    }
    try {
      const created = await api.addShoppingItem(selectedList.id, {
        name,
        ...(quickQuantity.trim() === ''
          ? {}
          : { quantity: quickQuantity.trim() }),
        ...(quickUnit === '' ? {} : { unit: quickUnit }),
        ...(quickStore.trim() === '' ? {} : { store: quickStore.trim() }),
        ...(quickCategory.trim() === ''
          ? {}
          : { category: quickCategory.trim() }),
        ...(quickVisibility === 'HOUSEHOLD'
          ? {}
          : {
              visibility: quickVisibility,
              ...(quickVisibility === 'SELECTED_USERS'
                ? { visibleUserIds: quickMembers }
                : {}),
            }),
      });
      if (created.store !== null) {
        setRememberedStores((currentMap) => {
          const next = new Map(currentMap);
          next.set(created.nameKey, created.store ?? '');
          return next;
        });
      }
      setQuickName('');
      setQuickQuantity('');
      setQuickUnit('');
      setQuickStore('');
      setQuickCategory('');
      setQuickVisibility('HOUSEHOLD');
      setQuickMembers([]);
      const storeNote =
        created.store === null ? '' : ` Store: ${created.store}.`;
      reload(`Added ${created.name}.${storeNote}`);
    } catch (error: unknown) {
      setNotice(apiErrorMessage(error, 'Could not add that item.'));
    }
  }

  async function toggleChecked(item: ShoppingItemResponse): Promise<void> {
    try {
      if (item.checked) {
        await api.uncheckShoppingItem(item.id);
        reload(`Unchecked ${item.name}.`);
        return;
      }
      const restock =
        pantryEnabled && addToPantry
          ? {
              restockRequested: true,
              ...(restockLocationId === ''
                ? {}
                : { locationId: restockLocationId }),
            }
          : { restockRequested: false };
      await api.checkShoppingItem(item.id, restock);
      reload(`Checked off ${item.name}.`);
    } catch (error: unknown) {
      setNotice(apiErrorMessage(error, 'Could not update that item.'));
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <PageHeader
        title={module.name}
        description={module.description}
        actions={
          <>
            <Button
              type="button"
              onClick={() => {
                setListName('');
                setListError(undefined);
                setListDialog({ kind: 'create' });
              }}
            >
              <Icon icon={Plus} size={20} />
              New list
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setGenerateOpen(true);
              }}
            >
              Generate from meal plan
            </Button>
          </>
        }
      />
      {notice === null ? null : <p role="status">{notice}</p>}
      {current === null ? (
        <LoadingState label="Loading shopping lists" />
      ) : null}
      {current?.error !== undefined ? (
        <ErrorState
          title="Could not load shopping lists"
          message={current.error}
          onRetry={() => {
            setAttempt((value) => value + 1);
          }}
        />
      ) : null}
      {current?.lists !== undefined && lists.length === 0 ? (
        <EmptyState
          title="No shopping lists yet"
          message="Create a list, then add items with just a name."
        />
      ) : null}
      {selectedList !== null ? (
        <>
          <section aria-label="Shopping lists" className="flex flex-col gap-3">
            <Select
              id="shopping-list-picker"
              label="Shopping list"
              value={selectedList.id}
              options={lists.map((list) => ({
                value: list.id,
                label: list.name,
              }))}
              onChange={(listId) => {
                updateView({ ...view, listId, storeFilter: '' });
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setListName(selectedList.name);
                  setListError(undefined);
                  setListDialog({ kind: 'rename' });
                }}
              >
                Rename list
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setListError(undefined);
                  setListDialog({ kind: 'delete' });
                }}
              >
                Delete list
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setClearError(undefined);
                  setClearOpen(true);
                }}
              >
                Clear checked
              </Button>
            </div>
          </section>
          <Form
            markerMode="optional"
            aria-label="Quick add"
            className="flex flex-col gap-3"
            onSubmit={(event) => void addItem(event)}
          >
            <Input
              id="shopping-quick-name"
              label="Add item"
              value={quickName}
              required
              onChange={setQuickName}
              description="A name is enough. Quantity, unit, store, category, and visibility are optional."
            />
            {learnedStore === null ? null : (
              <p role="status">Household default store: {learnedStore}</p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" className="w-full sm:w-auto">
                Add
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => {
                  setShowDetails((open) => !open);
                }}
              >
                {showDetails ? 'Hide details' : 'Optional details'}
              </Button>
            </div>
            {showDetails ? (
              <div className="grid grid-cols-1 gap-4">
                <Input
                  id="shopping-quick-quantity"
                  label="Quantity"
                  value={quickQuantity}
                  onChange={setQuickQuantity}
                />
                <Select
                  id="shopping-quick-unit"
                  label="Unit"
                  value={quickUnit}
                  options={unitChoices()}
                  onChange={setQuickUnit}
                />
                <Input
                  id="shopping-quick-store"
                  label="Store"
                  value={quickStore}
                  onChange={setQuickStore}
                  description={
                    learnedStore === null
                      ? undefined
                      : `Leave blank to use the household default, ${learnedStore}.`
                  }
                />
                <Input
                  id="shopping-quick-category"
                  label="Category"
                  value={quickCategory}
                  onChange={setQuickCategory}
                />
                <Select
                  id="shopping-quick-visibility"
                  label="Visibility"
                  value={quickVisibility}
                  options={visibilityChoices()}
                  onChange={(value) => {
                    if (isShoppingVisibility(value)) {
                      setQuickVisibility(value);
                    }
                  }}
                />
                {quickVisibility === 'SELECTED_USERS' ? (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="text-base font-medium">
                      Household members
                    </legend>
                    {members.map((member) => (
                      <Checkbox
                        key={member.id}
                        id={`shopping-quick-member-${member.id}`}
                        label={member.displayName}
                        checked={quickMembers.includes(member.id)}
                        onChange={(checked) => {
                          setQuickMembers((currentIds) =>
                            checked
                              ? [...currentIds, member.id]
                              : currentIds.filter((id) => id !== member.id),
                          );
                        }}
                      />
                    ))}
                  </fieldset>
                ) : null}
              </div>
            ) : null}
          </Form>
          <section aria-label="List view" className="grid grid-cols-1 gap-4">
            <Select
              id="shopping-group-view"
              label="Group items"
              value={view.groupView}
              options={[
                { value: 'flat', label: 'Flat list' },
                { value: 'store', label: 'By store' },
                { value: 'category', label: 'By category' },
              ]}
              onChange={(value) => {
                const groupView: ShoppingGroupView =
                  value === 'store' || value === 'category' ? value : 'flat';
                updateView({ ...view, groupView });
              }}
            />
            <Select
              id="shopping-store-filter"
              label="Store filter"
              value={view.storeFilter}
              options={[
                { value: '', label: 'All stores' },
                ...stores.map((store) => ({ value: store, label: store })),
              ]}
              onChange={(storeFilter) => {
                updateView({ ...view, storeFilter });
              }}
            />
            {pantryEnabled ? (
              <>
                <Switch
                  id="shopping-restock"
                  label="Add checked items to the pantry"
                  checked={addToPantry}
                  onChange={setAddToPantry}
                />
                {addToPantry ? (
                  <Select
                    id="shopping-restock-location"
                    label="Restock location"
                    value={restockLocationId}
                    options={[
                      { value: '', label: 'Default location' },
                      ...locations.map((location) => ({
                        value: location.id,
                        label: location.name,
                      })),
                    ]}
                    onChange={setRestockLocationId}
                  />
                ) : null}
              </>
            ) : (
              <p className="text-muted">
                Pantry is turned off, so checked items stay on the list only.
              </p>
            )}
          </section>
          {current?.items !== undefined && visibleItems.length === 0 ? (
            <EmptyState
              title={
                view.storeFilter === ''
                  ? 'This list is empty'
                  : 'No items for this store'
              }
              message={
                view.storeFilter === ''
                  ? 'Add an item with a name. Other fields can wait.'
                  : 'Nothing on this list is assigned to that store.'
              }
            />
          ) : null}
          {groups.map((group) => (
            <section
              key={group.key ?? 'unassigned'}
              aria-label={group.label}
              className="flex flex-col gap-3"
            >
              {view.groupView === 'flat' ? null : (
                <h2 className="text-xl font-semibold">{group.label}</h2>
              )}
              <ul className="flex flex-col gap-2">
                {group.items.map((item) => (
                  <ShoppingItemRow
                    key={item.id}
                    item={item}
                    onToggle={() => {
                      void toggleChecked(item);
                    }}
                    onEdit={() => {
                      setEditing(item);
                    }}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : null}
      {editing === null ? null : (
        <ShoppingItemSheet
          client={client}
          item={editing}
          members={members}
          onClose={() => {
            setEditing(null);
          }}
          onSaved={reload}
        />
      )}
      {generateOpen && selectedList !== null ? (
        <ShoppingGenerateDialog
          client={client}
          lists={lists}
          selectedListId={selectedList.id}
          mealPlanningEnabled={mealPlanningEnabled}
          pantryEnabled={pantryEnabled}
          onClose={() => {
            setGenerateOpen(false);
          }}
          onGenerated={(message, listId) => {
            updateView({ ...view, listId });
            reload(message);
          }}
        />
      ) : null}
      {listDialog.kind === 'closed' ? null : (
        <ListNameDialog
          kind={listDialog.kind}
          name={listName}
          error={listError}
          pending={listPending}
          listName={selectedList?.name ?? 'this list'}
          onName={setListName}
          onClose={() => {
            if (!listPending) {
              setListDialog({ kind: 'closed' });
            }
          }}
          onConfirm={() => {
            void submitListDialog();
          }}
        />
      )}
      {clearOpen ? (
        <Dialog
          open
          title="Clear checked items"
          description="Remove checked items you can see. Hidden items stay on the list."
          error={clearError}
          onClose={() => {
            if (!clearPending) {
              setClearOpen(false);
            }
          }}
          actions={
            <Button
              type="button"
              variant="danger"
              pending={clearPending}
              onClick={() => {
                if (selectedList === null) {
                  return;
                }
                setClearPending(true);
                setClearError(undefined);
                void api
                  .clearCheckedShoppingItems(selectedList.id)
                  .then((result) => {
                    reload(
                      result.clearedIds.length === 0
                        ? 'No checked items to clear.'
                        : `Cleared ${result.clearedIds.length} checked ${result.clearedIds.length === 1 ? 'item' : 'items'}.`,
                    );
                  })
                  .catch((error: unknown) => {
                    setClearError(
                      apiErrorMessage(error, 'Could not clear checked items.'),
                    );
                  })
                  .finally(() => {
                    setClearPending(false);
                  });
              }}
            >
              Clear checked items
            </Button>
          }
        />
      ) : null}
    </div>
  );

  async function submitListDialog(): Promise<void> {
    setListPending(true);
    setListError(undefined);
    try {
      if (listDialog.kind === 'create') {
        const created = await api.createShoppingList({ name: listName });
        updateView({ ...view, listId: created.id, storeFilter: '' });
        reload(`Created ${created.name}.`);
        return;
      }
      if (selectedList === null) {
        return;
      }
      if (listDialog.kind === 'rename') {
        const updated = await api.updateShoppingList(selectedList.id, {
          name: listName,
        });
        reload(`Renamed the list to ${updated.name}.`);
        return;
      }
      if (listDialog.kind === 'delete') {
        await api.deleteShoppingList(selectedList.id);
        updateView({ ...view, listId: null, storeFilter: '' });
        reload(`Deleted ${selectedList.name}.`);
      }
    } catch (error: unknown) {
      setListError(apiErrorMessage(error, 'Could not update that list.'));
    } finally {
      setListPending(false);
    }
  }
}

function ShoppingItemRow({
  item,
  onToggle,
  onEdit,
}: {
  item: ShoppingItemResponse;
  onToggle: () => void;
  onEdit: () => void;
}): ReactElement {
  const source = sourceModuleLabel(item.sourceModule);
  const quantity =
    item.quantity === null
      ? null
      : item.unit === null
        ? item.quantity
        : `${item.quantity} ${item.unit}`;
  return (
    <li
      className={`flex min-h-[44px] items-start gap-2 rounded-lg border border-line bg-surface p-2 ${
        item.checked ? 'text-muted' : 'text-foreground'
      }`}
    >
      <div className="min-w-0 flex-1">
        <Checkbox
          id={`shopping-item-${item.id}`}
          label={item.name}
          checked={item.checked}
          onChange={() => {
            onToggle();
          }}
        />
        <p className={`pl-8 text-sm ${item.checked ? 'line-through' : ''}`}>
          {[
            quantity,
            item.store,
            item.category,
            item.checked ? 'Checked' : null,
          ]
            .filter((part): part is string => part !== null && part !== '')
            .join(' · ')}
        </p>
        <div className="flex flex-wrap gap-2 pl-8 pt-1">
          {item.visibility === 'PRIVATE' ? (
            <span className="inline-flex items-center gap-1 text-sm">
              <Icon icon={Lock} size={16} />
              Private
            </span>
          ) : null}
          {item.visibility === 'SELECTED_USERS' ? (
            <span className="inline-flex items-center gap-1 text-sm">
              <Icon icon={Users} size={16} />
              Selected members
            </span>
          ) : null}
          {source === null ? null : (
            <span className="text-sm text-muted">{source}</span>
          )}
        </div>
      </div>
      <IconButton label={`Edit ${item.name}`} icon={Pencil} onClick={onEdit} />
    </li>
  );
}

function ListNameDialog({
  kind,
  name,
  error,
  pending,
  listName,
  onName,
  onClose,
  onConfirm,
}: {
  kind: 'create' | 'rename' | 'delete';
  name: string;
  error: string | undefined;
  pending: boolean;
  listName: string;
  onName: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}): ReactElement {
  const formId = useId();
  if (kind === 'delete') {
    return (
      <Dialog
        open
        title={`Delete ${listName}`}
        description={`Delete ${listName}. Items you can see are removed. Hidden items stay.`}
        error={error}
        onClose={onClose}
        actions={
          <Button
            type="button"
            variant="danger"
            pending={pending}
            onClick={onConfirm}
          >
            Delete {listName}
          </Button>
        }
      />
    );
  }
  return (
    <Dialog
      open
      title={kind === 'create' ? 'New shopping list' : `Rename ${listName}`}
      error={error}
      onClose={onClose}
      actions={
        <Button type="submit" form={formId} pending={pending}>
          {kind === 'create' ? 'Create list' : 'Save name'}
        </Button>
      }
    >
      <Form
        id={formId}
        markerMode="none"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm();
        }}
      >
        <Input
          id="shopping-list-name"
          label="List name"
          value={name}
          onChange={onName}
          required
        />
      </Form>
    </Dialog>
  );
}

async function loadShoppingPage(
  client: ApiClient,
  listId: string | null,
  pantryEnabled: boolean,
  signal: AbortSignal,
): Promise<Omit<ShoppingPage, 'key'>> {
  const [collection, memberList, locations] = await Promise.all([
    client.listShoppingLists(signal),
    client.listHouseholdMembers(signal).catch(() => ({ members: [] })),
    pantryEnabled
      ? client.listPantryLocations(signal).catch(() => ({
          locations: [],
          tree: [],
        }))
      : Promise.resolve({ locations: [], tree: [] }),
  ]);
  const selected =
    collection.lists.find((list) => list.id === listId) ??
    collection.lists[0] ??
    null;
  const items =
    selected === null
      ? []
      : (await client.listShoppingItems(selected.id, undefined, signal)).items;
  return {
    lists: collection.lists,
    items,
    members: memberList.members,
    locations: locations.locations,
  };
}
