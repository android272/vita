'use client';

import {
  isAbortError,
  type MealPlanEntryResponse,
  type MealPlanRangeResponse,
  type MealSlotResponse,
  type ModuleSummary,
  type RecipeResponse,
} from '@vita/core';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Input,
  LoadingState,
  Menu,
  PageHeader,
  SectionHeader,
} from '@vita/ui';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Plus,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import {
  addUtcDays,
  copyWeekNotice,
  entriesForCell,
  entryLabel,
  formatDayLabel,
  formatServings,
  formatShortDay,
  formatWeekRange,
  MEAL_PLAN_ROUTE,
  sortedSlots,
  utcToday,
  viewFromWorkspace,
  viewToWorkspace,
  weekDates,
  weekEnd,
  weekStartMonday,
  type MealPlanViewState,
} from './meal-plan-display';
import {
  dragItemLabel,
  dropTargetFromPoint,
  DROP_DATE_ATTR,
  DROP_SLOT_ATTR,
  type MealPlanDragItem,
  type MealPlanDropTarget,
} from './meal-plan-dnd';
import {
  MealPlanEntrySheet,
  type MealPlanDraftTarget,
} from './meal-plan-entry-sheet';
import { MealPlanMoveDialog } from './meal-plan-move-dialog';
import { MealPlanSlotsSheet } from './meal-plan-slots-sheet';
import { useNarrowLayout } from './use-narrow-layout';

interface MealPlanPage {
  key: string;
  range?: MealPlanRangeResponse;
  recipes?: RecipeResponse[];
  recipesError?: string;
  recipesDisabled?: boolean;
  error?: string;
}

type EntryPanel =
  | { kind: 'closed' }
  | { kind: 'create'; target: MealPlanDraftTarget }
  | { kind: 'edit'; entry: MealPlanEntryResponse };

export function MealPlanScreen({
  module,
}: {
  module: ModuleSummary;
}): ReactElement {
  usePageTitle(module.name);
  const { client, modules } = useModules();
  const workspace = useModuleWorkspace(module.id);
  const narrow = useNarrowLayout();
  const today = utcToday();
  const [view, setView] = useState<MealPlanViewState | null>(null);
  const [page, setPage] = useState<MealPlanPage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [recipeQuery, setRecipeQuery] = useState('');
  const [appliedRecipeQuery, setAppliedRecipeQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [copyPending, setCopyPending] = useState(false);
  const [entryPanel, setEntryPanel] = useState<EntryPanel>({ kind: 'closed' });
  const [moveEntry, setMoveEntry] = useState<MealPlanEntryResponse | null>(
    null,
  );
  const [deleteEntry, setDeleteEntry] = useState<MealPlanEntryResponse | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [deletePending, setDeletePending] = useState(false);
  const [slotsOpen, setSlotsOpen] = useState(false);
  const [dragItem, setDragItem] = useState<MealPlanDragItem | null>(null);
  const dragItemRef = useRef<MealPlanDragItem | null>(null);
  const recipesModule = modules?.find((entry) => entry.id === 'recipes');
  const recipesEnabled = recipesModule?.enabled !== false;
  const workspaceReady =
    workspace.phase === 'ready' || workspace.phase === 'landing';

  if (view === null && workspaceReady) {
    setView(viewFromWorkspace(workspace.state?.filters ?? {}, today));
  }

  const requestKey =
    view === null ? null : `${view.weekStart}:${appliedRecipeQuery}:${attempt}`;

  useEffect(() => {
    if (client === null || view === null || requestKey === null) {
      return;
    }
    const controller = new AbortController();
    const key = requestKey;
    const start = view.weekStart;
    const end = weekEnd(start);
    const recipeLoad = recipesEnabled
      ? client.searchRecipes(
          appliedRecipeQuery === '' ? {} : { q: appliedRecipeQuery },
          controller.signal,
        )
      : Promise.resolve({ recipes: [] as RecipeResponse[] });
    void Promise.all([
      client.listMealPlan(start, end, controller.signal),
      recipeLoad.then(
        (loaded) => ({ ok: true as const, recipes: loaded.recipes }),
        (error: unknown) => ({ ok: false as const, error }),
      ),
    ]).then(
      ([range, recipes]) => {
        if (controller.signal.aborted) {
          return;
        }
        if (!recipes.ok) {
          if (isAbortError(recipes.error)) {
            return;
          }
          setPage({
            key,
            range,
            recipes: [],
            recipesError: apiErrorMessage(
              recipes.error,
              'Could not load recipes.',
            ),
            recipesDisabled: !recipesEnabled,
          });
          return;
        }
        setPage({
          key,
          range,
          recipes: recipes.recipes.filter(
            (recipe) => recipe.moduleId === 'recipes',
          ),
          recipesDisabled: !recipesEnabled,
        });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setPage({
          key,
          error: apiErrorMessage(error, 'Could not load the meal plan.'),
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [appliedRecipeQuery, client, recipesEnabled, requestKey, view]);

  const current = page !== null && page.key === requestKey ? page : null;
  const slots = sortedSlots(current?.range?.slots ?? []);
  const entries = current?.range?.entries ?? [];
  const recipes = current?.recipes ?? [];

  if (client === null) {
    return (
      <ErrorState
        title="Meal planning is unavailable"
        message="The meal plan could not reach the Vita API."
      />
    );
  }

  if (view === null && workspace.phase === 'loading') {
    return <LoadingState label="Restoring Meal planning" />;
  }
  if (view === null && workspace.phase === 'error') {
    return (
      <ErrorState
        title="Could not restore Meal planning"
        message={workspace.error ?? 'Try again.'}
      />
    );
  }
  if (view === null) {
    return <LoadingState label="Restoring Meal planning" />;
  }

  function persist(next: MealPlanViewState): void {
    if (workspace.phase !== 'ready' && workspace.phase !== 'landing') {
      return;
    }
    void workspace
      .save({
        schemaVersion: 1,
        destination: MEAL_PLAN_ROUTE,
        selectedRecordId: null,
        tabs: [],
        filters: viewToWorkspace(next),
        sort: null,
        scroll: workspace.state?.scroll ?? null,
      })
      .catch((error: unknown) => {
        setNotice(
          apiErrorMessage(error, 'Could not remember this meal plan week.'),
        );
      });
  }

  function showWeek(weekStart: string, selectedDate?: string): void {
    const start = weekStartMonday(weekStart);
    const next: MealPlanViewState = {
      weekStart: start,
      selectedDate:
        selectedDate !== undefined &&
        selectedDate >= start &&
        selectedDate <= weekEnd(start)
          ? selectedDate
          : start === weekStartMonday(today)
            ? today
            : start,
    };
    setView(next);
    persist(next);
  }

  function reload(message: string): void {
    setNotice(message);
    setAttempt((value) => value + 1);
    setEntryPanel({ kind: 'closed' });
    setMoveEntry(null);
    setDeleteEntry(null);
    setSlotsOpen(false);
  }

  async function copyPreviousWeek(): Promise<void> {
    if (client === null || view === null) {
      return;
    }
    setCopyPending(true);
    setNotice(null);
    try {
      const copied = await client.copyMealPlanWeek({
        sourceWeekStart: addUtcDays(view.weekStart, -7),
        targetWeekStart: view.weekStart,
      });
      reload(copyWeekNotice(copied.copied.length));
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setNotice(apiErrorMessage(error, 'Could not copy the previous week.'));
      }
    } finally {
      setCopyPending(false);
    }
  }

  async function applyDrop(
    item: MealPlanDragItem,
    target: MealPlanDropTarget,
  ): Promise<void> {
    if (client === null) {
      return;
    }
    try {
      if (item.kind === 'recipe') {
        await client.createMealPlanEntry({
          date: target.date,
          slotId: target.slotId,
          recipeId: item.recipeId,
          servings: item.servings,
        });
        reload(`Added ${item.title} to ${formatDayLabel(target.date)}.`);
        return;
      }
      await client.moveMealPlanEntry(item.entryId, {
        date: target.date,
        slotId: target.slotId,
      });
      reload(`Moved ${item.title} to ${formatDayLabel(target.date)}.`);
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setNotice(
          apiErrorMessage(
            error,
            item.kind === 'recipe'
              ? 'Could not add that recipe to the plan.'
              : 'Could not move that meal.',
          ),
        );
      }
    }
  }

  function startDrag(
    event: ReactPointerEvent<HTMLElement>,
    item: MealPlanDragItem,
  ): void {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Some environments do not support pointer capture.
    }
    dragItemRef.current = item;
    setDragItem(item);
  }

  function finishDrag(event: ReactPointerEvent<HTMLElement>): void {
    const item = dragItemRef.current;
    dragItemRef.current = null;
    setDragItem(null);
    if (item === null) {
      return;
    }
    const target = dropTargetFromPoint(event.clientX, event.clientY);
    if (target === null) {
      setNotice('Drop the meal on a day and slot, or use Move.');
      return;
    }
    void applyDrop(item, target);
  }

  function cancelDrag(): void {
    dragItemRef.current = null;
    setDragItem(null);
  }

  function searchRecipes(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setAppliedRecipeQuery(recipeQuery.trim());
    setAttempt((value) => value + 1);
  }

  const days = weekDates(view.weekStart);
  const visibleDays = narrow ? [view.selectedDate] : days;
  const firstSlot = slots[0];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <PageHeader
        title={module.name}
        description={module.description}
        actions={
          <>
            <Button
              type="button"
              onClick={() => {
                if (firstSlot === undefined) {
                  setNotice('Add a meal slot before planning a meal.');
                  return;
                }
                setEntryPanel({
                  kind: 'create',
                  target: {
                    date: view.selectedDate,
                    slotId: firstSlot.id,
                    recipe: null,
                  },
                });
              }}
            >
              <Icon icon={Plus} size={20} />
              Add to plan
            </Button>
            <Button
              type="button"
              variant="secondary"
              pending={copyPending}
              onClick={() => {
                void copyPreviousWeek();
              }}
            >
              <Icon icon={Copy} size={20} />
              Copy previous week
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSlotsOpen(true);
              }}
            >
              Manage slots
            </Button>
          </>
        }
      />
      {notice === null ? null : <p role="status">{notice}</p>}
      {dragItem === null ? null : (
        <p role="status">
          Dragging {dragItemLabel(dragItem)}. Drop it on a day and meal slot.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <IconButton
          label="Previous week"
          icon={ChevronLeft}
          onClick={() => {
            showWeek(addUtcDays(view.weekStart, -7));
          }}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            showWeek(weekStartMonday(today), today);
          }}
        >
          This week
        </Button>
        <IconButton
          label="Next week"
          icon={ChevronRight}
          onClick={() => {
            showWeek(addUtcDays(view.weekStart, 7));
          }}
        />
        <p className="text-muted">{formatWeekRange(view.weekStart)}</p>
      </div>
      {narrow ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <IconButton
              label="Previous day"
              icon={ChevronLeft}
              onClick={() => {
                const previous = addUtcDays(view.selectedDate, -1);
                showWeek(previous, previous);
              }}
            />
            <p className="font-medium">{formatDayLabel(view.selectedDate)}</p>
            <IconButton
              label="Next day"
              icon={ChevronRight}
              onClick={() => {
                const next = addUtcDays(view.selectedDate, 1);
                showWeek(next, next);
              }}
            />
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Days this week"
          >
            {days.map((day) => (
              <Button
                key={day}
                type="button"
                variant={day === view.selectedDate ? 'primary' : 'secondary'}
                aria-pressed={day === view.selectedDate}
                onClick={() => {
                  showWeek(view.weekStart, day);
                }}
              >
                {formatShortDay(day)}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      <div
        className={
          narrow
            ? 'flex flex-col gap-6'
            : 'grid grid-cols-1 gap-6 xl:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]'
        }
      >
        <RecipePanel
          recipesEnabled={recipesEnabled}
          recipesError={current?.recipesError}
          recipes={recipes}
          loading={current === null}
          query={recipeQuery}
          onQuery={setRecipeQuery}
          onSearch={searchRecipes}
          onAdd={(recipe) => {
            if (firstSlot === undefined) {
              setNotice('Add a meal slot before planning a meal.');
              return;
            }
            setEntryPanel({
              kind: 'create',
              target: {
                date: view.selectedDate,
                slotId: firstSlot.id,
                recipe,
              },
            });
          }}
          onDragStart={startDrag}
          onDragEnd={finishDrag}
          onDragCancel={cancelDrag}
        />
        <section
          aria-label="Meal plan calendar"
          aria-busy={current === null}
          className="min-w-0"
        >
          {current === null ? <LoadingState label="Loading meal plan" /> : null}
          {current?.error !== undefined ? (
            <ErrorState
              title="Could not load the meal plan"
              message={current.error}
              onRetry={() => {
                setAttempt((value) => value + 1);
              }}
            />
          ) : null}
          {current?.range !== undefined && slots.length === 0 ? (
            <EmptyState
              title="No meal slots yet"
              message="Add a slot such as Breakfast or Dinner, then place meals on the week."
            />
          ) : null}
          {current?.range !== undefined && slots.length > 0 ? (
            narrow ? (
              <DayView
                date={view.selectedDate}
                slots={slots}
                entries={entries}
                onAdd={(slotId) => {
                  setEntryPanel({
                    kind: 'create',
                    target: {
                      date: view.selectedDate,
                      slotId,
                      recipe: null,
                    },
                  });
                }}
                onEdit={(entry) => {
                  setEntryPanel({ kind: 'edit', entry });
                }}
                onMove={setMoveEntry}
                onDelete={setDeleteEntry}
                onDragStart={startDrag}
                onDragEnd={finishDrag}
                onDragCancel={cancelDrag}
              />
            ) : (
              <WeekGrid
                days={visibleDays}
                slots={slots}
                entries={entries}
                today={today}
                onAdd={(date, slotId) => {
                  setEntryPanel({
                    kind: 'create',
                    target: { date, slotId, recipe: null },
                  });
                }}
                onEdit={(entry) => {
                  setEntryPanel({ kind: 'edit', entry });
                }}
                onMove={setMoveEntry}
                onDelete={setDeleteEntry}
                onDragStart={startDrag}
                onDragEnd={finishDrag}
                onDragCancel={cancelDrag}
              />
            )
          ) : null}
        </section>
      </div>
      <MealPlanEntrySheet
        key={
          entryPanel.kind === 'edit'
            ? `edit-${entryPanel.entry.id}`
            : entryPanel.kind === 'create'
              ? `create-${entryPanel.target.date}-${entryPanel.target.slotId}-${entryPanel.target.recipe?.id ?? 'title'}`
              : 'closed'
        }
        client={client}
        open={entryPanel.kind !== 'closed'}
        weekStart={view.weekStart}
        slots={slots}
        recipes={recipes}
        recipesAvailable={recipesEnabled}
        target={entryPanel.kind === 'create' ? entryPanel.target : null}
        entry={entryPanel.kind === 'edit' ? entryPanel.entry : null}
        onClose={() => {
          setEntryPanel({ kind: 'closed' });
        }}
        onSaved={reload}
      />
      <MealPlanMoveDialog
        key={moveEntry?.id ?? 'move-closed'}
        client={client}
        entry={moveEntry}
        weekStart={view.weekStart}
        slots={slots}
        onClose={() => {
          setMoveEntry(null);
        }}
        onMoved={reload}
      />
      <MealPlanSlotsSheet
        client={client}
        open={slotsOpen}
        slots={slots}
        onClose={() => {
          setSlotsOpen(false);
        }}
        onChanged={reload}
      />
      <Dialog
        open={deleteEntry !== null}
        title="Remove meal"
        description={
          deleteEntry === null
            ? undefined
            : `Remove ${entryLabel(deleteEntry)} from the plan?`
        }
        onClose={() => {
          setDeleteEntry(null);
          setDeleteError(undefined);
        }}
        error={deleteError}
      >
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="danger"
            pending={deletePending}
            onClick={() => {
              if (deleteEntry === null || client === null) {
                return;
              }
              setDeletePending(true);
              void client.deleteMealPlanEntry(deleteEntry.id).then(
                () => {
                  setDeletePending(false);
                  reload(`Removed ${entryLabel(deleteEntry)}.`);
                },
                (error: unknown) => {
                  setDeletePending(false);
                  if (!isAbortError(error)) {
                    setDeleteError(
                      apiErrorMessage(error, 'Could not remove this meal.'),
                    );
                  }
                },
              );
            }}
          >
            Remove meal
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setDeleteEntry(null);
            }}
          >
            Keep meal
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function RecipePanel({
  recipesEnabled,
  recipesError,
  recipes,
  loading,
  query,
  onQuery,
  onSearch,
  onAdd,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: {
  recipesEnabled: boolean;
  recipesError?: string;
  recipes: readonly RecipeResponse[];
  loading: boolean;
  query: string;
  onQuery: (value: string) => void;
  onSearch: (event: FormEvent<HTMLFormElement>) => void;
  onAdd: (recipe: RecipeResponse) => void;
  onDragStart: (
    event: ReactPointerEvent<HTMLElement>,
    item: MealPlanDragItem,
  ) => void;
  onDragEnd: (event: ReactPointerEvent<HTMLElement>) => void;
  onDragCancel: () => void;
}): ReactElement {
  return (
    <aside className="flex flex-col gap-4" aria-label="Recipes">
      <SectionHeader
        title="Recipes"
        description="Search, then drag a recipe onto a day, or use Add to plan."
      />
      {!recipesEnabled ? (
        <EmptyState
          title="Recipes is turned off"
          message="You can still add a meal by typing a title. Turn Recipes on to drag saved recipes onto the week."
        />
      ) : (
        <>
          <form
            aria-label="Recipe search"
            className="flex flex-col gap-3"
            onSubmit={onSearch}
          >
            <Input
              id="meal-plan-recipe-search"
              label="Search recipes"
              type="search"
              value={query}
              onChange={onQuery}
            />
            <Button type="submit">Search recipes</Button>
          </form>
          {loading ? <LoadingState label="Loading recipes" /> : null}
          {recipesError !== undefined ? (
            <ErrorState title="Could not load recipes" message={recipesError} />
          ) : null}
          {!loading && recipesError === undefined && recipes.length === 0 ? (
            <EmptyState
              title={
                query.trim() === '' ? 'No recipes yet' : 'No matching recipes'
              }
              message={
                query.trim() === ''
                  ? 'Save a recipe, or add a meal with a title.'
                  : 'Nothing matches that search. Try another name.'
              }
            />
          ) : null}
          <ul className="flex flex-col gap-2">
            {recipes.map((recipe) => (
              <li
                key={recipe.id}
                className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3"
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    className="inline-flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] shrink-0 touch-none items-center justify-center rounded-lg border border-line bg-background"
                    aria-label={`Drag ${recipe.title}`}
                    onPointerDown={(event) => {
                      onDragStart(event, {
                        kind: 'recipe',
                        recipeId: recipe.id,
                        title: recipe.title,
                        servings: recipe.servings,
                      });
                    }}
                    onPointerUp={onDragEnd}
                    onPointerCancel={onDragCancel}
                  >
                    <Icon icon={GripVertical} size={20} />
                  </button>
                  <div>
                    <p className="font-medium">{recipe.title}</p>
                    <p className="text-sm text-muted">
                      {formatServings(recipe.servings)}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    onAdd(recipe);
                  }}
                >
                  Add {recipe.title} to plan
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}

function WeekGrid({
  days,
  slots,
  entries,
  today,
  onAdd,
  onEdit,
  onMove,
  onDelete,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: {
  days: readonly string[];
  slots: readonly MealSlotResponse[];
  entries: readonly MealPlanEntryResponse[];
  today: string;
  onAdd: (date: string, slotId: string) => void;
  onEdit: (entry: MealPlanEntryResponse) => void;
  onMove: (entry: MealPlanEntryResponse) => void;
  onDelete: (entry: MealPlanEntryResponse) => void;
  onDragStart: (
    event: ReactPointerEvent<HTMLElement>,
    item: MealPlanDragItem,
  ) => void;
  onDragEnd: (event: ReactPointerEvent<HTMLElement>) => void;
  onDragCancel: () => void;
}): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">
        Scroll sideways to see every day of the week.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] border-collapse">
          <caption className="sr-only">Meals for this week</caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="border border-line bg-surface p-2 text-left"
              >
                Slot
              </th>
              {days.map((day) => (
                <th
                  key={day}
                  scope="col"
                  className="border border-line bg-surface p-2 text-left"
                >
                  {formatShortDay(day)}
                  {day === today ? (
                    <span className="mt-1 block text-sm text-muted">Today</span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slots.map((slot) => (
              <tr key={slot.id}>
                <th
                  scope="row"
                  className="border border-line bg-surface p-2 text-left align-top"
                >
                  {slot.name}
                </th>
                {days.map((day) => (
                  <td key={`${day}-${slot.id}`} className="align-top">
                    <MealCell
                      date={day}
                      slot={slot}
                      entries={entriesForCell(entries, day, slot.id)}
                      onAdd={onAdd}
                      onEdit={onEdit}
                      onMove={onMove}
                      onDelete={onDelete}
                      onDragStart={onDragStart}
                      onDragEnd={onDragEnd}
                      onDragCancel={onDragCancel}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DayView({
  date,
  slots,
  entries,
  onAdd,
  onEdit,
  onMove,
  onDelete,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: {
  date: string;
  slots: readonly MealSlotResponse[];
  entries: readonly MealPlanEntryResponse[];
  onAdd: (slotId: string) => void;
  onEdit: (entry: MealPlanEntryResponse) => void;
  onMove: (entry: MealPlanEntryResponse) => void;
  onDelete: (entry: MealPlanEntryResponse) => void;
  onDragStart: (
    event: ReactPointerEvent<HTMLElement>,
    item: MealPlanDragItem,
  ) => void;
  onDragEnd: (event: ReactPointerEvent<HTMLElement>) => void;
  onDragCancel: () => void;
}): ReactElement {
  return (
    <div className="flex flex-col gap-4">
      {slots.map((slot) => (
        <section
          key={slot.id}
          aria-label={`${slot.name} on ${formatDayLabel(date)}`}
        >
          <h3 className="mb-2 text-lg font-semibold">{slot.name}</h3>
          <MealCell
            date={date}
            slot={slot}
            entries={entriesForCell(entries, date, slot.id)}
            onAdd={(_day, slotId) => {
              onAdd(slotId);
            }}
            onEdit={onEdit}
            onMove={onMove}
            onDelete={onDelete}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            onDragCancel={onDragCancel}
          />
        </section>
      ))}
    </div>
  );
}

function MealCell({
  date,
  slot,
  entries,
  onAdd,
  onEdit,
  onMove,
  onDelete,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: {
  date: string;
  slot: MealSlotResponse;
  entries: readonly MealPlanEntryResponse[];
  onAdd: (date: string, slotId: string) => void;
  onEdit: (entry: MealPlanEntryResponse) => void;
  onMove: (entry: MealPlanEntryResponse) => void;
  onDelete: (entry: MealPlanEntryResponse) => void;
  onDragStart: (
    event: ReactPointerEvent<HTMLElement>,
    item: MealPlanDragItem,
  ) => void;
  onDragEnd: (event: ReactPointerEvent<HTMLElement>) => void;
  onDragCancel: () => void;
}): ReactElement {
  return (
    <div
      className="flex min-h-[6rem] flex-col gap-2 border border-line bg-background p-2"
      {...{
        [DROP_DATE_ATTR]: date,
        [DROP_SLOT_ATTR]: slot.id,
      }}
    >
      {entries.length === 0 ? (
        <p className="text-sm text-muted">No meal planned</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="rounded-lg border border-line bg-surface p-2"
            >
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  className="inline-flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] shrink-0 touch-none items-center justify-center rounded-lg border border-line bg-background"
                  aria-label={`Drag ${entryLabel(entry)}`}
                  onPointerDown={(event) => {
                    onDragStart(event, {
                      kind: 'entry',
                      entryId: entry.id,
                      title: entryLabel(entry),
                    });
                  }}
                  onPointerUp={onDragEnd}
                  onPointerCancel={onDragCancel}
                >
                  <Icon icon={GripVertical} size={20} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{entryLabel(entry)}</p>
                  <p className="text-sm text-muted">
                    {formatServings(entry.servings)}
                    {entry.note === null || entry.note === ''
                      ? ''
                      : ` · ${entry.note}`}
                  </p>
                </div>
              </div>
              <div className="mt-2">
                <Menu
                  label={`Actions for ${entryLabel(entry)}`}
                  items={[
                    {
                      id: 'edit',
                      label: 'Edit',
                      onSelect: () => {
                        onEdit(entry);
                      },
                    },
                    {
                      id: 'move',
                      label: 'Move',
                      onSelect: () => {
                        onMove(entry);
                      },
                    },
                    {
                      id: 'remove',
                      label: 'Remove',
                      onSelect: () => {
                        onDelete(entry);
                      },
                    },
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          onAdd(date, slot.id);
        }}
      >
        <Icon icon={Calendar} size={16} />
        Add to {slot.name} on {formatShortDay(date)}
      </Button>
    </div>
  );
}
