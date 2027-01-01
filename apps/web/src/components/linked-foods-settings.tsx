'use client';

import {
  isAbortError,
  type LinkedFoodAdminStatus,
  type LinkedFoodSource,
} from '@vita/core';
import { Button, Card, ProgressBar } from '@vita/ui';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { FormAlert } from './form-controls';
import { useSession } from './vita-context';

const POLL_MS = 1500;
const SOURCE_LABEL: Record<LinkedFoodSource, string> = {
  USDA_FDC: 'USDA FoodData Central',
  CNF: 'Canadian Nutrient File',
  OPEN_FOOD_FACTS: 'Open Food Facts',
};

export function LinkedFoodsSettings(): ReactElement {
  const { client } = useSession();
  const [status, setStatus] = useState<LinkedFoodAdminStatus | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobState, setJobState] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    try {
      const next = await client.getLinkedFoodStatus();
      setStatus(next);
      setErrorMessage(null);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setErrorMessage(
        apiErrorMessage(error, 'Could not load linked food status.'),
      );
    }
  }, [client]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const next = await client.getLinkedFoodStatus(controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        setStatus(next);
        setErrorMessage(null);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) {
          return;
        }
        setErrorMessage(
          apiErrorMessage(error, 'Could not load linked food status.'),
        );
      }
    })();
    return () => {
      controller.abort();
    };
  }, [client]);

  useEffect(() => {
    if (jobId === null) {
      return;
    }
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const job = await client.getLinkedFoodRebuildJob(jobId);
          setJobState(job.state);
          if (job.state === 'completed' || job.state === 'failed') {
            setJobId(null);
            setPending(false);
            if (job.error !== null) {
              setActionError(job.error);
            }
            await reload();
          }
        } catch (error: unknown) {
          if (!isAbortError(error)) {
            setActionError(
              apiErrorMessage(error, 'Could not read rebuild progress.'),
            );
            setPending(false);
            setJobId(null);
          }
        }
      })();
    }, POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [client, jobId, reload]);

  async function rebuild(): Promise<void> {
    setPending(true);
    setActionError(null);
    try {
      const queued = await client.rebuildLinkedFoods();
      setJobId(queued.jobId);
      setJobState('queued');
    } catch (error: unknown) {
      setPending(false);
      setActionError(
        apiErrorMessage(error, 'Could not start the combined food rebuild.'),
      );
    }
  }

  async function move(
    source: LinkedFoodSource,
    direction: -1 | 1,
  ): Promise<void> {
    if (status === null) {
      return;
    }
    const next = [...status.priority];
    const index = next.indexOf(source);
    const swap = index + direction;
    if (index < 0 || swap < 0 || swap >= next.length) {
      return;
    }
    const current = next[index];
    const other = next[swap];
    if (current === undefined || other === undefined) {
      return;
    }
    next[index] = other;
    next[swap] = current;
    setPending(true);
    setActionError(null);
    try {
      const updated = await client.setLinkedFoodPriority(next);
      setStatus(updated);
    } catch (error: unknown) {
      setActionError(
        apiErrorMessage(error, 'Could not change source priority.'),
      );
    } finally {
      setPending(false);
    }
  }

  async function toggleSource(source: LinkedFoodSource): Promise<void> {
    if (status === null) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      const updated = status.withdrawnSources.includes(source)
        ? await client.restoreLinkedFoodSource(source)
        : await client.removeLinkedFoodSource(source);
      setStatus(updated);
    } catch (error: unknown) {
      setActionError(apiErrorMessage(error, 'Could not update that source.'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card title="Linked foods">
      <p className="mb-3 text-sm text-muted">
        Combined foods keep every source record and pick each nutrient from the
        highest-priority source that has it. Rebuild after imports or whenever
        you change priority.
      </p>
      <FormAlert message={actionError ?? errorMessage} />
      {status === null ? (
        <p className="text-sm text-muted">Loading linked foods.</p>
      ) : (
        <>
          <p className="mb-3 text-sm">
            {status.linkedFoodCount} combined food
            {status.linkedFoodCount === 1 ? '' : 's'}.
          </p>
          <ol className="mb-4 flex flex-col gap-2">
            {status.priority.map((source, index) => (
              <li
                key={source}
                className="flex min-h-11 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <span>
                  {index + 1}. {SOURCE_LABEL[source]}
                  {status.withdrawnSources.includes(source)
                    ? ' (withdrawn)'
                    : ''}
                </span>
                <span className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void move(source, -1);
                    }}
                    disabled={pending || index === 0}
                  >
                    Move up
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void move(source, 1);
                    }}
                    disabled={pending || index === status.priority.length - 1}
                  >
                    Move down
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void toggleSource(source);
                    }}
                    disabled={pending}
                  >
                    {status.withdrawnSources.includes(source)
                      ? 'Restore'
                      : 'Withdraw'}
                  </Button>
                </span>
              </li>
            ))}
          </ol>
          <Button
            onClick={() => {
              void rebuild();
            }}
            disabled={pending}
            pending={pending}
          >
            Rebuild combined foods
          </Button>
          {jobState === null ? null : (
            <div className="mt-3 flex flex-col gap-2">
              <ProgressBar
                value={jobState === 'completed' ? 100 : 40}
                label="Combined food rebuild progress"
              />
              <p className="text-sm">Rebuild {jobState}.</p>
            </div>
          )}
          {status.lastRebuild?.error === null ||
          status.lastRebuild === null ? null : (
            <p className="mt-2 text-sm text-danger">
              {status.lastRebuild.error}
            </p>
          )}
        </>
      )}
    </Card>
  );
}
