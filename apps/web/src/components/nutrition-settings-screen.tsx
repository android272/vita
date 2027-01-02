'use client';

import {
  isAbortError,
  type ReferenceImportReport,
  type ReferenceImportSummary,
  type UsdaDatasetId,
  type UsdaNutritionOverview,
  type UsdaUiStatus,
} from '@vita/core';
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  LoadingState,
  ProgressBar,
} from '@vita/ui';
import { Database, Upload } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { usePageTitle } from '../lib/page-title';
import { CnfNutritionSettings } from './cnf-nutrition-settings';
import { FormAlert } from './form-controls';
import { LinkedFoodsSettings } from './linked-foods-settings';
import { SettingsFrame } from './settings-frame';
import { useSession } from './vita-context';

const POLL_MS = 1500;

export function NutritionSettingsScreen(): ReactElement {
  usePageTitle('Nutrition data');
  const { client, profile } = useSession();
  const admin = profile.user.role === 'ADMIN';
  const [overview, setOverview] = useState<UsdaNutritionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selected, setSelected] = useState<UsdaDatasetId[]>([
    'foundation',
    'sr_legacy',
  ]);
  const [pending, setPending] = useState(false);
  const [uploadName, setUploadName] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [resumePath, setResumePath] = useState('');
  const [resumeFile, setResumeFile] = useState<File | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const next = await client.getUsdaNutritionOverview();
      setOverview(next);
      setErrorMessage(null);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setErrorMessage(
        apiErrorMessage(error, 'Could not load USDA nutrition status.'),
      );
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const next = await client.getUsdaNutritionOverview(controller.signal);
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
          apiErrorMessage(error, 'Could not load USDA nutrition status.'),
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
  useEffect(() => {
    if (!batchActive) {
      return;
    }
    const timer = window.setInterval(() => {
      void reload();
    }, POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [batchActive, reload]);

  const locked = pending || batchActive;
  const selectedLabels = useMemo(() => {
    if (overview === null) {
      return [];
    }
    return overview.datasets
      .filter((dataset) => selected.includes(dataset.id))
      .map((dataset) => dataset.label);
  }, [overview, selected]);

  async function importSelected(): Promise<void> {
    if (locked || selected.length === 0) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      await client.startUsdaDownload(selected);
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not start the USDA import.'),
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
      await client.uploadUsdaZip(uploadFile);
      setUploadFile(null);
      setUploadName(null);
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not upload the USDA zip.'),
        );
      }
    } finally {
      setPending(false);
    }
  }

  async function resumeFromPath(importId: string): Promise<void> {
    if (locked || resumePath.trim() === '') {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      await client.resumeUsdaImport(importId, resumePath.trim());
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not resume the USDA import.'),
        );
      }
    } finally {
      setPending(false);
    }
  }

  async function resumeFromUpload(importId: string): Promise<void> {
    if (locked || resumeFile === null) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      await client.resumeUsdaUpload(importId, resumeFile);
      setResumeFile(null);
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not resume the USDA import.'),
        );
      }
    } finally {
      setPending(false);
    }
  }

  async function resumeFromDownload(importId: string): Promise<void> {
    if (locked) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      await client.resumeUsdaDownload(importId);
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not resume the USDA import.'),
        );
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
      await client.pruneUsdaStaging();
      await reload();
    } catch (error: unknown) {
      if (!isAbortError(error)) {
        setActionError(
          apiErrorMessage(error, 'Could not prune USDA staging rows.'),
        );
      }
    } finally {
      setPending(false);
    }
  }

  function toggleDataset(id: UsdaDatasetId, checked: boolean): void {
    setSelected((current) => {
      if (checked) {
        return current.includes(id) ? current : [...current, id];
      }
      return current.filter((entry) => entry !== id);
    });
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    setUploadFile(file);
    setUploadName(file?.name ?? null);
  }

  if (!admin) {
    return (
      <SettingsFrame section="nutrition">
        <p>Admin role is required.</p>
      </SettingsFrame>
    );
  }

  return (
    <SettingsFrame section="nutrition">
      <p className="leading-7 text-muted">
        Import Foundation Foods and SR Legacy from this page. Vita downloads
        those USDA CSV zips only when you start an import. Recipe, pantry, and
        food search read the local catalog.
      </p>
      <FormAlert message={actionError} />
      {overview === null && loading ? (
        <LoadingState label="Loading USDA nutrition status" />
      ) : null}
      {overview === null && !loading ? (
        <ErrorState
          title="Could not load nutrition data"
          message={errorMessage ?? 'Could not load USDA nutrition status.'}
          onRetry={() => {
            setLoading(true);
            void reload();
          }}
        />
      ) : null}
      {overview === null ? null : (
        <>
          <Card title="Current catalog">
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

          <Card title="Import datasets">
            <p className="mb-3 text-sm leading-6 text-muted">
              Select one or both datasets, then import them in order. The page
              stays here and shows live status for each dataset.
            </p>
            <ul className="flex flex-col gap-3" aria-label="USDA datasets">
              {overview.datasets.map((dataset) => {
                const item = overview.batch?.items.find(
                  (entry) => entry.datasetId === dataset.id,
                );
                return (
                  <li
                    key={dataset.id}
                    className="rounded-lg border border-line bg-background p-3"
                  >
                    <Checkbox
                      id={`usda-dataset-${dataset.id}`}
                      label={dataset.label}
                      description={`${dataset.datasetVersion}. ${dataset.description}`}
                      checked={selected.includes(dataset.id)}
                      disabled={locked}
                      onChange={(checked) => {
                        toggleDataset(dataset.id, checked);
                      }}
                    />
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
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 flex flex-col gap-3">
              <Button
                onClick={() => {
                  void importSelected();
                }}
                disabled={locked || selected.length === 0}
                pending={pending}
              >
                Import selected
              </Button>
              {overview.batch === null ? (
                <p className="text-sm text-muted">
                  You can start an import now.
                  {selectedLabels.length === 0
                    ? ' Select at least one dataset.'
                    : ` Selected: ${selectedLabels.join(', ')}.`}
                </p>
              ) : (
                <BatchBanner
                  current={overview.batch.currentDatasetId}
                  queued={overview.batch.queuedDatasetIds}
                  items={overview.batch.items}
                  active={overview.batch.active}
                />
              )}
            </div>
          </Card>

          <Card title="Upload a USDA zip">
            <p className="mb-3 text-sm leading-6 text-muted">
              Use this on an offline or air-gapped server, or for a custom USDA
              CSV zip. The zip must contain the FoodData Central CSV layout.
            </p>
            <label
              htmlFor="usda-zip-upload"
              className="mb-3 flex min-h-12 cursor-pointer items-center gap-2 text-base"
            >
              <Upload aria-hidden className="size-5" />
              <span>{uploadName ?? 'Choose a USDA CSV zip'}</span>
            </label>
            <input
              id="usda-zip-upload"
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
              Upload and import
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

          <Card title="Import history">
            {overview.history.length === 0 ? (
              <EmptyState
                title="No USDA imports yet"
                message="Import Foundation Foods or SR Legacy to fill the catalog."
              />
            ) : (
              <ul
                className="flex flex-col gap-3"
                aria-label="Nutrition import history"
              >
                {overview.history.slice(0, 10).map((row) => (
                  <ImportHistoryItem
                    key={row.id}
                    row={row}
                    expanded={expandedId === row.id}
                    locked={locked}
                    resumePath={resumePath}
                    onResumePath={setResumePath}
                    onResumeFile={setResumeFile}
                    resumeFileName={resumeFile?.name ?? null}
                    onToggle={() => {
                      setExpandedId((current) =>
                        current === row.id ? null : row.id,
                      );
                    }}
                    onResumePathSubmit={() => {
                      void resumeFromPath(row.id);
                    }}
                    onResumeUpload={() => {
                      void resumeFromUpload(row.id);
                    }}
                    onResumeDownload={() => {
                      void resumeFromDownload(row.id);
                    }}
                  />
                ))}
              </ul>
            )}
          </Card>

          {overview.retainedStaging.length === 0 ? null : (
            <Card title="Retained staging">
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
                Prune staging
              </Button>
            </Card>
          )}
        </>
      )}
      <CnfNutritionSettings />
      <LinkedFoodsSettings />
      <p className="flex items-center gap-2 text-sm text-muted">
        <Database aria-hidden className="size-4" />
        Branded Foods stay off. Use the server CLI if you need that larger
        dataset.
      </p>
    </SettingsFrame>
  );
}

function ImportHistoryItem({
  row,
  expanded,
  locked,
  resumePath,
  resumeFileName,
  onResumePath,
  onResumeFile,
  onToggle,
  onResumePathSubmit,
  onResumeUpload,
  onResumeDownload,
}: {
  row: ReferenceImportSummary;
  expanded: boolean;
  locked: boolean;
  resumePath: string;
  resumeFileName: string | null;
  onResumePath: (value: string) => void;
  onResumeFile: (file: File | null) => void;
  onToggle: () => void;
  onResumePathSubmit: () => void;
  onResumeUpload: () => void;
  onResumeDownload: () => void;
}): ReactElement {
  const duration =
    row.report?.durations.totalMs === null ||
    row.report?.durations.totalMs === undefined
      ? 'Duration unavailable'
      : formatDuration(row.report.durations.totalMs);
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
          {sourceLabel(row.sourceCode)} · {row.translationStatus} · {duration}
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
      {row.resumable ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-muted">
            This import stopped before it finished. Resume continues from the
            last committed batch. Gzip files are read from the beginning, but
            foods already written are not imported again.
          </p>
          <label className="flex flex-col gap-1">
            <span>Server path of the original files</span>
            <input
              className="min-h-11 rounded-md border border-line bg-background px-3"
              value={resumePath}
              disabled={locked}
              onChange={(event) => {
                onResumePath(event.target.value);
              }}
            />
          </label>
          <Button
            onClick={onResumePathSubmit}
            disabled={locked || resumePath.trim() === ''}
          >
            Resume
          </Button>
          <label
            htmlFor={`usda-resume-upload-${row.id}`}
            className="flex min-h-11 cursor-pointer items-center gap-2"
          >
            <Upload aria-hidden className="size-5" />
            <span>{resumeFileName ?? 'Supply the original zip again'}</span>
          </label>
          <input
            id={`usda-resume-upload-${row.id}`}
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            disabled={locked}
            onChange={(event) => {
              onResumeFile(event.target.files?.[0] ?? null);
            }}
          />
          <Button
            variant="secondary"
            onClick={onResumeUpload}
            disabled={locked || resumeFileName === null}
          >
            Resume with uploaded zip
          </Button>
          <Button
            variant="secondary"
            onClick={onResumeDownload}
            disabled={locked}
          >
            Download again and resume
          </Button>
        </div>
      ) : null}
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
            <dt className="text-muted">{entityLabel(entity)}</dt>
            <dd>
              Read {counts.read}, staged {counts.staged}, imported{' '}
              {counts.imported}, updated {counts.updated}, skipped{' '}
              {counts.skipped}, rejected {counts.rejected}
            </dd>
          </div>
        ))}
      </dl>
      <ReasonList
        title="Skipped"
        groups={report.skipped}
        other={report.skippedOtherCount}
      />
      <ReasonList
        title="Rejected"
        groups={report.rejected}
        other={report.rejectedOtherCount}
      />
      {report.unmappedCodes.length === 0 ? null : (
        <div>
          <p className="font-medium">Unmapped nutrients</p>
          <ul className="mt-1 flex flex-col gap-1">
            {report.unmappedCodes.map((nutrient) => (
              <li key={nutrient.sourceCode}>
                {nutrient.sourceCode}: {nutrient.count}
              </li>
            ))}
          </ul>
          {report.unmappedCodesOtherCount > 0 ? (
            <p className="text-muted">
              Other unmapped nutrients: {report.unmappedCodesOtherCount}
            </p>
          ) : null}
        </div>
      )}
      <div>
        <p className="font-medium">Phase durations</p>
        <ul className="mt-1 flex flex-col gap-1 text-muted">
          {durationRows(report).map((entry) => (
            <li key={entry.label}>
              {entry.label}: {entry.value}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ReasonList({
  title,
  groups,
  other,
}: {
  title: string;
  groups: ReferenceImportReport['skipped'];
  other: number;
}): ReactElement | null {
  if (groups.length === 0 && other === 0) {
    return null;
  }
  return (
    <div>
      <p className="font-medium">{title}</p>
      <ul className="mt-1 flex flex-col gap-1">
        {groups.map((group) => (
          <li key={`${group.entityType}:${group.reason}`}>
            {entityLabel(group.entityType)} · {group.reason} · {group.count}
            {group.samples.length === 0
              ? ''
              : ` · ${group.samples
                  .map(
                    (sample) =>
                      sample.sourceId ??
                      `${sample.fileName ?? 'file'} row ${sample.rowNumber ?? '?'}`,
                  )
                  .join(', ')}`}
          </li>
        ))}
      </ul>
      {other > 0 ? <p className="text-muted">Other: {other}</p> : null}
    </div>
  );
}

function DatasetImportProgress({
  item,
}: {
  item: NonNullable<UsdaNutritionOverview['batch']>['items'][number];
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
      {progressCounters(item) === null ? null : (
        <p className="text-sm text-muted">{progressCounters(item)}</p>
      )}
      {item.error === null ? null : (
        <p className="text-sm text-danger">{item.error}</p>
      )}
    </div>
  );
}

function progressCounters(
  item: NonNullable<UsdaNutritionOverview['batch']>['items'][number],
): string | null {
  const parts: string[] = [];
  if (typeof item.processedRows === 'number') {
    parts.push(`${item.processedRows} rows`);
  }
  if (typeof item.processedBytes === 'number') {
    if (typeof item.totalBytes === 'number' && item.totalBytes > 0) {
      parts.push(`${item.processedBytes} of ${item.totalBytes} bytes`);
    } else {
      parts.push(`${item.processedBytes} bytes`);
    }
  }
  return parts.length === 0 ? null : parts.join(', ');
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

function BatchBanner({
  current,
  queued,
  items,
  active,
}: {
  current: string | null;
  queued: string[];
  items: Array<{ datasetId: string; label: string; status: UsdaUiStatus }>;
  active: boolean;
}): ReactElement {
  const currentLabel =
    items.find((item) => item.datasetId === current)?.label ?? current;
  const queuedLabels = queued.map(
    (id) => items.find((item) => item.datasetId === id)?.label ?? id,
  );
  return (
    <div className="rounded-lg border border-line p-3 text-sm" role="status">
      <p>
        {active
          ? `An import is running${currentLabel === null ? '' : `: ${currentLabel}`}. New imports stay disabled until this batch finishes.`
          : 'The last import finished. You can start another import now.'}
      </p>
      {queuedLabels.length === 0 ? null : (
        <p className="mt-1 text-muted">
          Queued next: {queuedLabels.join(', ')}
        </p>
      )}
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

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) {
    return `${milliseconds} ms`;
  }
  return `${(milliseconds / 1000).toFixed(1)} s`;
}

function sourceLabel(source: string): string {
  if (source === 'USDA_FDC') {
    return 'USDA FoodData Central';
  }
  if (source === 'CNF') {
    return 'Canadian Nutrient File';
  }
  return 'Open Food Facts';
}

function entityLabel(entity: string): string {
  if (entity === 'nutrientDefinitions') {
    return 'Nutrient definitions';
  }
  if (entity === 'foodNutrients') {
    return 'Food nutrients';
  }
  if (entity === 'referenceData') {
    return 'Reference data';
  }
  if (entity === 'foods') {
    return 'Foods';
  }
  if (entity === 'portions') {
    return 'Portions';
  }
  return entity;
}

function durationRows(
  report: ReferenceImportReport,
): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [];
  const entries: Array<[string, number | null]> = [
    ['Downloading', report.durations.downloadingMs],
    ['Extracting', report.durations.extractingMs],
    ['Reading', report.durations.readingMs],
    ['Staging', report.durations.stagingMs],
    ['Validating and translating', report.durations.validatingMs],
    ['Writing the catalog', report.durations.writingMs],
    ['Purging staging', report.durations.purgingMs],
    ['Total', report.durations.totalMs],
  ];
  for (const [label, value] of entries) {
    if (value === null) {
      continue;
    }
    rows.push({ label, value: formatDuration(value) });
  }
  return rows;
}
