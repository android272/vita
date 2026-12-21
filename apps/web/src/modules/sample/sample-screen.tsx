'use client';

import type { ModuleSummary } from '@vita/core';
import {
  clearSessionDraft,
  LoadingState,
  readSessionDraft,
  writeSessionDraft,
} from '@vita/ui';
import { useEffect, useState, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import { useModules } from '../../components/modules-context';
import { useUnsavedWork } from '../../components/unsaved-work';

const DRAFT_ID = 'note';

/**
 * Reference module screen. Workspace restore waits for the server.
 * The title draft uses sessionStorage. The private reminder stays in memory.
 */
export function SampleScreen({
  module,
}: {
  module: ModuleSummary;
}): ReactElement {
  usePageTitle(module.name);
  const { client } = useModules();
  const unsaved = useUnsavedWork();
  const workspace = useModuleWorkspace(module.id);
  const [title, setTitle] = useState(
    () => readSessionDraft(module.id, DRAFT_ID) ?? '',
  );
  const [privateReminder, setPrivateReminder] = useState('');
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (workspace.phase !== 'ready' || client === null) {
      return;
    }
    const selected = workspace.state?.selectedRecordId;
    if (selected === null || selected === undefined) {
      return;
    }
    const controller = new AbortController();
    void client.listSampleNotes(controller.signal).then(
      (notes) => {
        if (controller.signal.aborted) {
          return;
        }
        setSelectedTitle(
          notes.find((note) => note.id === selected)?.title ?? null,
        );
      },
      () => {
        if (!controller.signal.aborted) {
          setSelectedTitle(null);
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [client, module.id, workspace.phase, workspace.state?.selectedRecordId]);

  useEffect(() => {
    unsaved.setDirty(
      module.id,
      title.trim() !== '' || privateReminder.trim() !== '',
    );
    return () => {
      unsaved.setDirty(module.id, false);
    };
  }, [module.id, privateReminder, title, unsaved]);

  async function save(): Promise<void> {
    const trimmed = title.trim();
    if (trimmed === '') {
      setMessage('A title is required.');
      return;
    }
    if (client === null) {
      setMessage('API base URL is not configured.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const note = await client.createSampleNote({ title: trimmed });
      clearSessionDraft(module.id, DRAFT_ID);
      setTitle('');
      setPrivateReminder('');
      unsaved.setDirty(module.id, false);
      await workspace.save({
        schemaVersion: 1,
        destination: `/sample/notes/${note.id}`,
        selectedRecordId: note.id,
        tabs: [],
        filters: {},
        sort: null,
        scroll: null,
      });
      setSelectedTitle(note.title);
      setMessage('Saved.');
    } catch (error: unknown) {
      setMessage(apiErrorMessage(error, 'Could not save the note.'));
    } finally {
      setSaving(false);
    }
  }

  if (workspace.phase === 'error') {
    return <p role="alert">{workspace.error ?? 'Could not restore Sample.'}</p>;
  }
  if (workspace.phase === 'loading') {
    return <LoadingState label="Restoring Sample" />;
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">{module.name}</h1>
      <p className="leading-7">{module.description}</p>
      {workspace.phase === 'landing' ? (
        <p role="status">
          The saved workspace could not be restored
          {workspace.reason === null ? '.' : ` (${workspace.reason}).`}
        </p>
      ) : null}
      {selectedTitle === null ? null : (
        <p>
          Open note: <span className="font-medium">{selectedTitle}</span>
        </p>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="text-sm font-medium" htmlFor="sample-title">
          Note title
        </label>
        <input
          id="sample-title"
          value={title}
          onChange={(event) => {
            const next = event.target.value;
            setTitle(next);
            writeSessionDraft(module.id, DRAFT_ID, next);
          }}
          className="min-h-12 rounded-lg border border-line bg-surface px-3"
        />
        <label className="text-sm font-medium" htmlFor="sample-private">
          Private reminder
        </label>
        <p id="sample-private-hint" className="text-sm text-muted">
          This stays in memory until you leave the page. It is not saved with
          the note and is not stored in the browser.
        </p>
        <input
          id="sample-private"
          aria-describedby="sample-private-hint"
          value={privateReminder}
          onChange={(event) => {
            setPrivateReminder(event.target.value);
          }}
          className="min-h-12 rounded-lg border border-line bg-surface px-3"
        />
        <button
          type="submit"
          className="inline-flex min-h-12 items-center justify-center rounded-lg bg-foreground px-4 font-medium text-background"
          disabled={saving}
        >
          Save note
        </button>
      </form>
      {message === null ? null : <p role="status">{message}</p>}
    </div>
  );
}
