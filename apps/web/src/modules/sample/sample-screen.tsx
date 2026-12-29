'use client';

import type { ModuleSummary } from '@vita/core';
import {
  clearSessionDraft,
  Input,
  LoadingState,
  readSessionDraft,
  writeSessionDraft,
} from '@vita/ui';
import { useEffect, useRef, useState, type ReactElement } from 'react';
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
  const saveRef = useRef<() => Promise<boolean>>(async () => false);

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

  async function save(): Promise<boolean> {
    const trimmed = title.trim();
    if (trimmed === '') {
      setMessage('A title is required.');
      return false;
    }
    if (client === null) {
      setMessage('API base URL is not configured.');
      return false;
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
      return true;
    } catch (error: unknown) {
      setMessage(apiErrorMessage(error, 'Could not save the note.'));
      return false;
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    return unsaved.registerSave(module.id, () => saveRef.current());
  }, [module.id, unsaved]);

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
        <Input
          id="sample-title"
          label="Note title"
          value={title}
          onChange={(next) => {
            setTitle(next);
            writeSessionDraft(module.id, DRAFT_ID, next);
          }}
        />
        <Input
          id="sample-private"
          label="Private reminder"
          description="This stays in memory until you leave the page. It is not saved with the note and is not stored in the browser."
          value={privateReminder}
          onChange={setPrivateReminder}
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
