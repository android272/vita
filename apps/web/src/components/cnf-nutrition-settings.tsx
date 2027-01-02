'use client';

import {
  isAbortError,
  type CnfNutritionOverview,
  type ReferenceImportReport,
  type ReferenceImportSummary,
} from '@vita/core';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  ProgressBar,
} from '@vita/ui';
import { Upload } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { FormAlert } from './form-controls';
import { useSession } from './vita-context';

const POLL_MS = 1500;

export function CnfNutritionSettings(): ReactElement {
  const { client } = useSession();
  const [overview, setOverview] = useState<CnfNutritionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [uploadName, setUploadName] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const next = await client.getCnfNutritionOverview();
      setOverview(next);
      setErrorMessage(null);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setErrorMessage(
        apiErrorMessage(error, 'Could not load CNF nutrition status.'),
      );
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const next = await client.getCnfNutritionOverview(controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        setOverview(next);
        setErrorMessage(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }
        setErrorMessage(
          apiErrorMessage(error, 'Could not load CNF nutrition status.'),
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [client]);

  const batchActive = overview?.batch?.active === true;
  const queueBusy = overview?.queueBusy === true;
  useEffect(() => {
    if (!batchActive && !queueBusy) {
      return;
    }
    const timer = window.setInterval(() => {
      void reload();
    }, POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [batchActive, queueBusy, reload]);

  const locked = pending || batchActive || queueBusy;

  async function importOfficial(): Promise<void> {
    if (locked) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      await client.startCnfDownload();
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not start the CNF import.'),
        );
      }
    } finally {
      setPending(false);
    }
  }

  async function uploadZip(): Promise<void> {
    if (locked || uploadFile === null) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      await client.uploadCnfZip(uploadFile);
      setUploadFile(null);
      setUploadName(null);
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(apiErrorMessage(error, 'Could not upload the CNF zip.'));
      }
    } finally {
      setPending(false);
    }
  }

  async function pruneStaging(): Promise<void> {
    if (pending) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      await client.pruneCnfStaging();
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not prune CNF staging rows.'),
        );
      }
    } finally {
      setPending(false);
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    setUploadFile(file);
    setUploadName(file?.name ?? null);
  }

  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby="cnf-settings-heading"
    >
      <h2 id="cnf-settings-heading" className="text-xl font-medium">
        Canadian Nutrient File
      </h2>
      <p className="leading-7 text-muted">
        Import the official CNF 2026 ZIP from this page. Vita downloads that
        file only when you start an import. Recipe, pantry, and food search read
        the local catalog.
      </p>
      <FormAlert message={actionError} />
      {overview === null && loading ? (
        <LoadingState label="Loading CNF nutrition status" />
      ) : null}
      {overview === null && !loading ? (
        <ErrorState
          title="Could not load Canadian Nutrient File data"
          message={errorMessage ?? 'Could not load CNF nutrition status.'}
          onRetry={() => {
            setLoading(true);
            void reload();
          }}
        />
      ) : null}
      {overview === null ? null : (
        <>
          <Card title="CNF catalog">
            <dl className="grid gap-3 sm:grid-cols-2">
              <StatusItem
                label="Last dataset"
                value={overview.catalog.lastDatasetVersion ?? 'None imported'}
              />
              <StatusItem
                label="Last imported"
                value={formatTimestamp(overview.catalog.lastImportedAt)}
              />
              <StatusItem
                label="Foods"
                value={String(overview.catalog.foodCount)}
              />
              <StatusItem
                label="Nutrients"
                value={String(overview.catalog.nutrientCount)}
              />
              <StatusItem
                label="Portions"
                value={String(overview.catalog.portionCount)}
              />
            </dl>
          </Card>

          <Card title="Import CNF 2026">
            <p className="mb-3 text-sm leading-6 text-muted">
              Download the official Canadian Nutrient File 2026 ZIP, then import
              it. The page stays here and shows live status.
            </p>
            {overview.datasets.map((dataset) => {
              const item = overview.batch?.items.find(
                (entry) => entry.datasetId === dataset.id,
              );
              return (
                <div
                  key={dataset.id}
                  className="rounded-lg border border-line bg-background p-3"
                >
                  <p className="font-medium">{dataset.label}</p>
                  <p className="text-sm text-muted">
                    {dataset.datasetVersion}. {dataset.description}
                  </p>
                  {item === undefined ? null : (
                    <DatasetImportProgress item={item} />
                  )}
                  {item?.foodCount === null ||
                  item?.foodCount === undefined ? null : (
                    <p className="mt-1 text-sm text-muted">
                      {item.foodCount} foods, {item.nutrientCount} nutrients,{' '}
                      {item.portionCount} portions
                    </p>
                  )}
                </div>
              );
            })}
            <div className="mt-4 flex flex-col gap-3">
              <Button
                onClick={() => {
                  void importOfficial();
                }}
                disabled={locked}
                pending={pending}
              >
                Import CNF 2026
              </Button>
              {overview.batch === null ? (
                <p className="text-sm text-muted">
                  {queueBusy
                    ? 'Another nutrition import is running. New imports stay disabled until it finishes.'
                    : 'You can start a CNF import now.'}
                </p>
              ) : (
                <p className="text-sm" role="status">
                  {overview.batch.active
                    ? 'A CNF import is running. New imports stay disabled until it finishes.'
                    : 'The last CNF import finished. You can start another import now.'}
                </p>
              )}
            </div>
          </Card>

          <Card title="Upload a CNF zip">
            <p className="mb-3 text-sm leading-6 text-muted">
              Use this on an offline or air-gapped server. The zip must contain
              the Canadian Nutrient File 2026 CSV layout.
            </p>
            <label
              htmlFor="cnf-zip-upload"
              className="mb-3 flex min-h-12 cursor-pointer items-center gap-2 text-base"
            >
              <Upload aria-hidden className="size-5" />
              <span>{uploadName ?? 'Choose a CNF CSV zip'}</span>
            </label>
            <input
              id="cnf-zip-upload"
              type="file"
              accept=".zip,application/zip"
              className="sr-only"
              disabled={locked}
              onChange={onFileChange}
            />
            <Button
              onClick={() => {
                void uploadZip();
              }}
              disabled={locked || uploadFile === null}
              pending={pending}
            >
              Upload and import CNF
            </Button>
            {overview.batch?.items
              .filter((item) => item.datasetId === 'upload')
              .map((item) => (
                <div key={item.jobId} className="mt-3">
                  <DatasetImportProgress item={item} />
                  {item.foodCount === null ? null : (
                    <p className="mt-1 text-sm text-muted">
                      {item.foodCount} foods, {item.nutrientCount} nutrients,{' '}
                      {item.portionCount} portions
                    </p>
                  )}
                </div>
              ))}
          </Card>

          <Card title="CNF import history">
            {overview.history.length === 0 ? (
              <EmptyState
                title="No CNF imports yet"
                message="Import Canadian Nutrient File 2026 to add those foods."
              />
            ) : (
              <ul
                className="flex flex-col gap-3"
                aria-label="CNF import history"
              >
                {overview.history.slice(0, 10).map((row) => (
                  <ImportHistoryItem
                    key={row.id}
                    row={row}
                    expanded={expandedId === row.id}
                    onToggle={() => {
                      setExpandedId((current) =>
                        current === row.id ? null : row.id,
                      );
                    }}
                  />
                ))}
              </ul>
            )}
          </Card>

          {overview.retainedStaging.length === 0 ? null : (
            <Card title="Retained CNF staging">
              <p className="mb-3 text-sm leading-6 text-muted">
                Staging rows were kept for debugging or left after a failed
                import. Prune deletes those raw rows and keeps the import
                history and catalog foods.
              </p>
              <ul className="mb-3 flex flex-col gap-2 text-sm">
                {overview.retainedStaging.map((row) => (
                  <li key={row.id}>
                    {row.datasetVersion} · {row.translationStatus}
                  </li>
                ))}
              </ul>
              <Button
                variant="secondary"
                onClick={() => {
                  void pruneStaging();
                }}
                disabled={pending}
                pending={pending}
              >
                Prune CNF staging
              </Button>
            </Card>
          )}
        </>
      )}
    </section>
  );
}

function ImportHistoryItem({
  row,
  expanded,
  onToggle,
}: {
  row: ReferenceImportSummary;
  expanded: boolean;
  onToggle: () => void;
}): ReactElement {
  return (
    <li className="rounded-lg border border-line p-3 text-sm">
      <button
        type="button"
        className="flex min-h-11 w-full flex-col items-start gap-1 text-left"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className="font-medium">{row.datasetVersion}</span>
        <span className="text-muted">
          {row.translationStatus} · {formatTimestamp(row.loadedAt)}
        </span>
      </button>
      <p>
        {row.entityCounts?.foods ?? row.totalImportedCount ?? 0} foods,{' '}
        {row.entityCounts?.nutrientDefinitions ?? 0} nutrients,{' '}
        {row.entityCounts?.portions ?? 0} portions
      </p>
      {row.errorMessage === null ? null : (
        <p className="text-danger">{row.errorMessage}</p>
      )}
      {expanded ? <ImportReportDetails report={row.report} /> : null}
    </li>
  );
}

function ImportReportDetails({
  report,
}: {
  report: ReferenceImportReport | null;
}): ReactElement {
  if (report === null) {
    return <p className="mt-3 text-muted">No report available</p>;
  }
  return (
    <div className="mt-3 flex flex-col gap-3">
      {report.complete ? null : (
        <p className="text-warning">This report is incomplete.</p>
      )}
      <dl className="grid gap-2 sm:grid-cols-2">
        {Object.entries(report.entities).map(([entity, counts]) => (
          <div key={entity}>
            <dt className="text-muted">{entity}</dt>
            <dd>
              Read {counts.read}, staged {counts.staged}, imported{' '}
              {counts.imported}, updated {counts.updated}, skipped{' '}
              {counts.skipped}, rejected {counts.rejected}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function DatasetImportProgress({
  item,
}: {
  item: NonNullable<CnfNutritionOverview['batch']>['items'][number];
}): ReactElement {
  const stage = `${item.stageLabel} · ${item.progressPercent}%`;
  return (
    <div className="mt-3 flex flex-col gap-2">
      <ProgressBar
        value={item.progressPercent}
        label={`${item.label} import progress`}
      />
      <p className="text-sm">
        <span className="sr-only">Status: </span>
        {stage}
      </p>
      {item.error === null ? null : (
        <p className="text-sm text-danger">{item.error}</p>
      )}
    </div>
  );
}

function StatusItem({
  label,
  value,
}: {
  label: string;
  value: string;
}): ReactElement {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-base">{value}</dd>
    </div>
  );
}

function formatTimestamp(value: string | null): string {
  if (value === null) {
    return 'Never';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}
