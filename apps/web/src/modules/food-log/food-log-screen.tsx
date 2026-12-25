'use client';

import {
  ApiClientError,
  isAbortError,
  type FoodLogEntryResponse,
  type FoodLogTotalsResponse,
  type HouseholdMemberSummary,
  type ModuleSummary,
} from '@vita/core';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Icon,
  IconButton,
  LoadingState,
  Menu,
  PageHeader,
  RestrictedState,
  Select,
} from '@vita/ui';
import { ChevronLeft, ChevronRight, Plus, Utensils } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import {
  addUtcDays,
  entryLabel,
  entryMeasure,
  FOOD_LOG_ROUTE,
  formatDayLabel,
  formatNutrient,
  groupEntriesByTime,
  partialNutritionNote,
  utcToday,
  viewFromWorkspace,
  viewToWorkspace,
  type FoodLogViewState,
} from './food-log-display';
import { FoodLogEntrySheet } from './food-log-entry-sheet';

interface FoodLogPage {
  key: string;
  signedInUserId?: string;
  members?: HouseholdMemberSummary[];
  entries?: FoodLogEntryResponse[];
  totals?: FoodLogTotalsResponse;
  restricted?: boolean;
  error?: string;
}

type EntryPanel =
  | { kind: 'closed' }
  | { kind: 'create' }
  | { kind: 'edit'; entry: FoodLogEntryResponse };

const fieldClassName =
  'mt-1 min-h-[44px] w-full rounded-lg border border-line bg-surface px-3 text-base text-foreground';

export function FoodLogScreen({
  module,
}: {
  module: ModuleSummary;
}): ReactElement {
  usePageTitle(module.name);
  const { client, modules } = useModules();
  const workspace = useModuleWorkspace(module.id);
  const today = utcToday();
  const recipesEnabled =
    modules?.find((entry) => entry.id === 'recipes')?.enabled !== false;
  const [view, setView] = useState<FoodLogViewState | null>(null);
  const [page, setPage] = useState<FoodLogPage | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [entryPanel, setEntryPanel] = useState<EntryPanel>({ kind: 'closed' });
  const [deleteEntry, setDeleteEntry] = useState<FoodLogEntryResponse | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [deletePending, setDeletePending] = useState(false);
  const workspaceReady =
    workspace.phase === 'ready' || workspace.phase === 'landing';

  const requestKey =
    view === null || view.userId === null
      ? view === null
        ? null
        : `pending:${attempt}`
      : `${view.date}:${view.userId}:${attempt}`;

  useEffect(() => {
    if (client === null || !workspaceReady || view !== null) {
      return;
    }
    const controller = new AbortController();
    void client.me(controller.signal).then(
      (profile) => {
        if (controller.signal.aborted) {
          return;
        }
        setView(
          viewFromWorkspace(
            workspace.state?.filters ?? {},
            today,
            profile.user.id,
          ),
        );
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setPage({
          key: `pending:${attempt}`,
          error: apiErrorMessage(error, 'Could not load the signed-in user.'),
        });
        setView({ date: today, userId: null });
      },
    );
    return () => {
      controller.abort();
    };
  }, [attempt, client, today, view, workspace.state?.filters, workspaceReady]);

  useEffect(() => {
    if (
      client === null ||
      view === null ||
      view.userId === null ||
      requestKey === null
    ) {
      return;
    }
    const controller = new AbortController();
    const key = requestKey;
    const date = view.date;
    const userId = view.userId;
    void Promise.all([
      client.me(controller.signal),
      client.listHouseholdMembers(controller.signal).catch(() => ({
        members: [] as HouseholdMemberSummary[],
      })),
      client.listFoodLog({ userId, start: date, end: date }, controller.signal),
      client.getFoodLogTotals({ date, userId }, controller.signal).then(
        (totals) => ({ ok: true as const, totals }),
        (error: unknown) => ({ ok: false as const, error }),
      ),
    ]).then(
      ([profile, memberList, list, totalsResult]) => {
        if (controller.signal.aborted) {
          return;
        }
        const members =
          memberList.members.length > 0
            ? memberList.members
            : [
                {
                  id: profile.user.id,
                  displayName: profile.user.displayName,
                  role: profile.householdRole ?? 'MEMBER',
                },
              ];
        if (!totalsResult.ok) {
          if (isAbortError(totalsResult.error)) {
            return;
          }
          if (
            totalsResult.error instanceof ApiClientError &&
            totalsResult.error.status === 404
          ) {
            setPage({
              key,
              signedInUserId: profile.user.id,
              members,
              restricted: true,
            });
            return;
          }
          setPage({
            key,
            signedInUserId: profile.user.id,
            members,
            error: apiErrorMessage(
              totalsResult.error,
              'Could not load daily totals.',
            ),
          });
          return;
        }
        setPage({
          key,
          signedInUserId: profile.user.id,
          members,
          entries: list.entries.filter((entry) => entry.userId === userId),
          totals: totalsResult.totals,
        });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        if (error instanceof ApiClientError && error.status === 404) {
          setPage({
            key,
            restricted: true,
          });
          return;
        }
        setPage({
          key,
          error: apiErrorMessage(error, 'Could not load the food log.'),
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, [client, requestKey, view]);

  const current = page !== null && page.key === requestKey ? page : null;
  const signedInUserId = current?.signedInUserId ?? view?.userId ?? null;
  const viewingOwnDay =
    view?.userId !== null &&
    signedInUserId !== null &&
    view?.userId === signedInUserId;
  const canWrite = viewingOwnDay && current?.restricted !== true;

  if (client === null) {
    return (
      <ErrorState
        title="Food log is unavailable"
        message="The food log could not reach the Vita API."
      />
    );
  }

  if (view === null && workspace.phase === 'loading') {
    return <LoadingState label="Restoring Food log" />;
  }
  if (view === null && workspace.phase === 'error') {
    return (
      <ErrorState
        title="Could not restore Food log"
        message={workspace.error ?? 'Try again.'}
      />
    );
  }
  if (view === null) {
    return <LoadingState label="Restoring Food log" />;
  }

  function persist(next: FoodLogViewState): void {
    if (workspace.phase !== 'ready' && workspace.phase !== 'landing') {
      return;
    }
    void workspace
      .save({
        schemaVersion: 1,
        destination: FOOD_LOG_ROUTE,
        selectedRecordId: null,
        tabs: [],
        filters: viewToWorkspace(next),
        sort: null,
        scroll: workspace.state?.scroll ?? null,
      })
      .catch((error: unknown) => {
        setNotice(
          apiErrorMessage(error, 'Could not remember this food log day.'),
        );
      });
  }

  function showDay(next: FoodLogViewState): void {
    setView(next);
    persist(next);
  }

  function reload(message: string): void {
    setNotice(message);
    setAttempt((value) => value + 1);
    setEntryPanel({ kind: 'closed' });
    setDeleteEntry(null);
  }

  async function confirmDelete(): Promise<void> {
    if (client === null || deleteEntry === null) {
      return;
    }
    setDeletePending(true);
    setDeleteError(undefined);
    try {
      await client.deleteFoodLogEntry(deleteEntry.id);
      reload('Entry deleted.');
    } catch (caught: unknown) {
      setDeleteError(
        apiErrorMessage(caught, 'Could not delete this food log entry.'),
      );
    } finally {
      setDeletePending(false);
    }
  }

  const members = current?.members ?? [];
  const memberOptions = members.map((member) => ({
    value: member.id,
    label:
      member.id === signedInUserId
        ? `${member.displayName} (you)`
        : member.displayName,
  }));
  const selectedMember =
    members.find((member) => member.id === view.userId) ?? null;
  const groups = groupEntriesByTime(current?.entries ?? []);
  const totals = current?.totals;
  const partialNote =
    totals === undefined ? null : partialNutritionNote(totals);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        title={module.name}
        description="Record what you ate. Another member's day is shown only when they have shared it or you manage it."
        actions={
          canWrite ? (
            <Button
              type="button"
              onClick={() => {
                setEntryPanel({ kind: 'create' });
              }}
            >
              <Icon icon={Plus} size={20} />
              Add entry
            </Button>
          ) : undefined
        }
      />
      {notice === null ? null : <p role="status">{notice}</p>}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <IconButton
            label="Previous day"
            icon={ChevronLeft}
            onClick={() => {
              if (view.userId === null) {
                return;
              }
              showDay({ date: addUtcDays(view.date, -1), userId: view.userId });
            }}
          />
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (view.userId === null) {
                return;
              }
              showDay({ date: today, userId: view.userId });
            }}
          >
            Today
          </Button>
          <IconButton
            label="Next day"
            icon={ChevronRight}
            onClick={() => {
              if (view.userId === null) {
                return;
              }
              showDay({ date: addUtcDays(view.date, 1), userId: view.userId });
            }}
          />
          <p className="font-medium">{formatDayLabel(view.date)}</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="food-log-date" label="Day">
            {(field) => (
              <input
                {...field}
                type="date"
                value={view.date}
                className={fieldClassName}
                onChange={(event) => {
                  const nextDate = event.target.value;
                  if (nextDate === '' || view.userId === null) {
                    return;
                  }
                  showDay({ date: nextDate, userId: view.userId });
                }}
              />
            )}
          </Field>
          {memberOptions.length === 0 ? null : (
            <Select
              id="food-log-member"
              label="Household member"
              value={view.userId ?? ''}
              options={memberOptions}
              onChange={(userId) => {
                showDay({ date: view.date, userId });
              }}
            />
          )}
        </div>
      </div>
      {current === null ? <LoadingState label="Loading food log" /> : null}
      {current?.error !== undefined ? (
        <ErrorState
          title="Could not load the food log"
          message={current.error}
          onRetry={() => {
            setAttempt((value) => value + 1);
          }}
        />
      ) : null}
      {current?.restricted === true ? (
        <RestrictedState
          title="This food log is not available"
          message="You can open another member's day only when they have shared it or you manage it. No entries from that day are shown."
        />
      ) : null}
      {current !== null &&
      current.error === undefined &&
      current.restricted !== true ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
          <Card title="Daily totals">
            {totals === undefined ? (
              <p className="text-muted">Totals are not available.</p>
            ) : totals.nutrients.length === 0 ? (
              <p className="text-muted">
                No nutrition totals for this day yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {totals.nutrients.map((nutrient) => (
                  <li
                    key={nutrient.code}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <span>{nutrient.name}</span>
                    <span className="font-medium">
                      {formatNutrient(nutrient)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {partialNote === null ? null : (
              <p role="status" className="mt-3 text-sm text-warning">
                {partialNote}
              </p>
            )}
          </Card>
          <section aria-label="Food log entries" className="min-w-0">
            {groups.length === 0 ? (
              <EmptyState
                title="Nothing logged yet"
                message={
                  canWrite
                    ? 'Add a recipe, a catalog food, or free text for this day.'
                    : selectedMember === null
                      ? 'This day has no entries you can see.'
                      : `This day has no entries you can see for ${selectedMember.displayName}.`
                }
              />
            ) : (
              <div className="flex flex-col gap-5">
                {groups.map((group) => (
                  <section
                    key={group.key}
                    aria-label={`Entries at ${group.label}`}
                  >
                    <h2 className="text-lg font-semibold">{group.label}</h2>
                    <ul className="mt-2 flex flex-col gap-3">
                      {group.entries.map((entry) => (
                        <li
                          key={entry.id}
                          className="rounded-lg border border-line bg-surface p-3"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                            <div className="flex min-w-0 flex-1 items-start gap-3">
                              {entry.photo === null ? (
                                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-line text-muted">
                                  <Icon icon={Utensils} size={20} />
                                </span>
                              ) : (
                                <FoodLogPhotoThumb
                                  src={
                                    entry.photo.thumbnailUrl ??
                                    entry.photo.contentUrl
                                  }
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="font-medium">
                                  {entryLabel(entry)}
                                </p>
                                {entryMeasure(entry) === null ? null : (
                                  <p className="text-sm text-muted">
                                    {entryMeasure(entry)}
                                  </p>
                                )}
                                {entry.note === null ||
                                entry.note.trim() === '' ? null : (
                                  <p className="mt-1 text-sm">{entry.note}</p>
                                )}
                                {entry.nutrition.status ===
                                'complete' ? null : (
                                  <p className="mt-1 text-sm text-warning">
                                    {entry.nutrition.status === 'missing'
                                      ? 'Nutrition is missing for this entry.'
                                      : 'Nutrition is partial for this entry.'}
                                  </p>
                                )}
                              </div>
                            </div>
                            {canWrite ? (
                              <div className="sm:shrink-0">
                                <Menu
                                  label={`Actions for ${entryLabel(entry)}`}
                                  items={[
                                    {
                                      id: 'edit',
                                      label: 'Edit',
                                      onSelect: () => {
                                        setEntryPanel({ kind: 'edit', entry });
                                      },
                                    },
                                    {
                                      id: 'delete',
                                      label: 'Delete',
                                      onSelect: () => {
                                        setDeleteEntry(entry);
                                        setDeleteError(undefined);
                                      },
                                    },
                                  ]}
                                />
                              </div>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
      {entryPanel.kind === 'closed' || view.userId === null ? null : (
        <FoodLogEntrySheet
          key={
            entryPanel.kind === 'edit'
              ? entryPanel.entry.id
              : `create:${view.date}`
          }
          client={client}
          open
          date={view.date}
          userId={view.userId}
          recipesEnabled={recipesEnabled}
          entry={entryPanel.kind === 'edit' ? entryPanel.entry : null}
          onClose={() => {
            setEntryPanel({ kind: 'closed' });
          }}
          onSaved={(message) => {
            reload(message);
          }}
        />
      )}
      <Dialog
        open={deleteEntry !== null}
        title="Delete entry"
        description={
          deleteEntry === null
            ? undefined
            : `Delete ${entryLabel(deleteEntry)} from this day?`
        }
        onClose={() => {
          if (!deletePending) {
            setDeleteEntry(null);
          }
        }}
        error={deleteError}
      >
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="danger"
            pending={deletePending}
            onClick={() => {
              void confirmDelete();
            }}
          >
            Delete entry
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={deletePending}
            onClick={() => {
              setDeleteEntry(null);
            }}
          >
            Cancel
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function FoodLogPhotoThumb({ src }: { src: string }): ReactElement {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-line text-muted">
        <Icon icon={Utensils} size={20} />
      </span>
    );
  }
  return (
    // The session cookie authorizes this API file route. next/image would not send it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className="h-14 w-14 shrink-0 rounded-lg border border-line object-cover"
      onError={() => {
        setFailed(true);
      }}
    />
  );
}
