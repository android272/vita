'use client';

import { isAbortError, type ModuleSummary } from '@vita/core';
import {
  ErrorState,
  LoadingState,
  clearSessionDraft,
  readSessionDraft,
  writeSessionDraft,
} from '@vita/ui';
import { useRouter } from 'next/navigation';
import { flushSync } from 'react-dom';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ModuleAvailability } from '../../components/module-screen';
import { useModules } from '../../components/modules-context';
import { useUnsavedWork } from '../../components/unsaved-work';
import { apiErrorMessage } from '../../lib/api-error-message';
import { usePageTitle } from '../../lib/page-title';
import { useModuleWorkspace } from '../../lib/use-module-workspace';
import { RecipeForm } from './recipe-form';
import {
  emptyRecipeErrors,
  emptyRecipeForm,
  firstInvalidFieldId,
  isRecipeDraftId,
  readRecipeDraft,
  recipeFormFromResponse,
  recipeFormsEqual,
  serializeRecipeDraft,
  validateRecipeForm,
  withTrailingBlankRows,
  type RecipeDraftRead,
  type RecipeFormErrorMap,
  type RecipeFormValues,
} from './recipe-form-state';

const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

export function RecipeCreateScreen(): ReactElement {
  return (
    <ModuleAvailability moduleId="recipes">
      {(module) => <RecipeEditor module={module} recipeId={null} />}
    </ModuleAvailability>
  );
}

export function RecipeEditScreen({
  recipeId,
}: {
  recipeId: string;
}): ReactElement {
  return (
    <ModuleAvailability moduleId="recipes">
      {(module) => (
        <RecipeEditor module={module} recipeId={recipeId.toLowerCase()} />
      )}
    </ModuleAvailability>
  );
}

function RecipeEditor({
  module,
  recipeId,
}: {
  module: ModuleSummary;
  recipeId: string | null;
}): ReactElement {
  const { client } = useModules();
  const router = useRouter();
  const unsaved = useUnsavedWork();
  const workspace = useModuleWorkspace(module.id);
  const [baseline, setBaseline] = useState<RecipeFormValues | null>(null);
  const [values, setValues] = useState<RecipeFormValues | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<RecipeFormErrorMap>(emptyRecipeErrors());
  const [pending, setPending] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | undefined>(undefined);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);
  const [hadPhoto, setHadPhoto] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(recipeId);
  const [attempt, setAttempt] = useState(0);
  const [draftWriteError, setDraftWriteError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const closing = useRef(false);
  const loadedId = useRef<string | null>(null);
  const workspaceSaved = useRef<string | null>(null);
  const baselineRef = useRef(baseline);
  const savedIdRef = useRef(savedId);
  const previewRef = useRef<string | null>(null);
  const valuesRef = useRef(values);
  const photoErrorRef = useRef(photoError);
  const pendingRef = useRef(pending);
  const clientRef = useRef(client);
  const saveFromLeaveRef = useRef<() => Promise<boolean>>(async () => false);
  const dirtySource = `recipes-form-${recipeId ?? 'new'}`;
  const pageTitle =
    values?.title.trim() || (recipeId === null ? 'New recipe' : 'Edit recipe');

  usePageTitle(pageTitle);

  if (recipeId === null && baseline === null && values === null) {
    const empty = emptyRecipeForm();
    const draft = safeRead('new');
    setBaseline(empty);
    if (draft.status === 'restored') {
      setValues(draft.values);
      setNote('Restored an unsaved draft from this browser tab.');
    } else {
      setValues(empty);
      setNote(
        draft.status === 'invalid'
          ? `${draft.message} The form is blank.`
          : null,
      );
    }
  }

  useEffect(() => {
    baselineRef.current = baseline;
    savedIdRef.current = savedId;
    valuesRef.current = values;
    photoErrorRef.current = photoError;
    pendingRef.current = pending;
    clientRef.current = client;
    saveFromLeaveRef.current = saveFromLeave;
  });

  useEffect(() => {
    return () => {
      if (previewRef.current !== null) {
        URL.revokeObjectURL(previewRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (recipeId === null || client === null) {
      return;
    }
    const loadKey = `${recipeId}:${attempt}`;
    if (loadedId.current === loadKey) {
      return;
    }
    const controller = new AbortController();
    void client.getRecipe(recipeId, controller.signal).then(
      (recipe) => {
        if (controller.signal.aborted) {
          return;
        }
        loadedId.current = loadKey;
        const form = recipeFormFromResponse(recipe);
        setBaseline(form);
        setHadPhoto(recipe.photo !== null);
        setLoadError(null);
        const draft = safeRead(recipeId);
        setExistingPhotoUrl(recipe.photo?.contentUrl ?? null);
        if (draft.status === 'restored') {
          setValues(draft.values);
          setNote('Restored an unsaved draft from this browser tab.');
          return;
        }
        setValues(form);
        setNote(
          draft.status === 'invalid'
            ? `${draft.message} The form is showing the saved recipe.`
            : null,
        );
      },
      (caught: unknown) => {
        if (controller.signal.aborted || isAbortError(caught)) {
          return;
        }
        setLoadError(apiErrorMessage(caught, 'Could not load this recipe.'));
      },
    );
    return () => {
      controller.abort();
    };
  }, [attempt, client, recipeId]);

  useEffect(() => {
    if (values === null || baseline === null || closing.current) {
      return;
    }
    const dirty = !recipeFormsEqual(values, baseline) || photoFile !== null;
    unsaved.setDirty(dirtySource, dirty);
    const draftId = savedId ?? 'new';
    if (!isRecipeDraftId(draftId)) {
      return;
    }
    try {
      if (!dirty) {
        clearSessionDraft('recipes', draftId);
      } else {
        writeSessionDraft('recipes', draftId, serializeRecipeDraft(values));
      }
    } catch (caught: unknown) {
      const message = draftFailure(caught);
      queueMicrotask(() => {
        setDraftWriteError(message);
      });
    }
  }, [baseline, dirtySource, photoFile, savedId, unsaved, values]);

  useEffect(() => {
    return unsaved.subscribeDiscard(() => {
      const draftId = savedIdRef.current ?? 'new';
      if (isRecipeDraftId(draftId)) {
        clearSessionDraft('recipes', draftId);
      }
      const next = baselineRef.current;
      if (next !== null) {
        setValues(withTrailingBlankRows(copyForm(next)));
      }
      setPhotoFile(null);
      replacePreview(null);
      setPhotoError(undefined);
      setErrors(emptyRecipeErrors());
      setNote(null);
    });
  }, [unsaved]);

  useEffect(() => {
    return () => {
      unsaved.setDirty(dirtySource, false);
    };
  }, [dirtySource, unsaved]);

  useEffect(() => {
    return unsaved.registerSave(dirtySource, () => saveFromLeaveRef.current());
  }, [dirtySource, unsaved]);

  const { phase, state, save } = workspace;
  useEffect(() => {
    if (phase !== 'ready' && phase !== 'landing') {
      return;
    }
    const recordId = savedId;
    const destination =
      recordId === null ? '/recipes/new' : `/recipes/${recordId}/edit`;
    const marker = `${destination}:${recordId ?? ''}`;
    if (workspaceSaved.current === marker) {
      return;
    }
    if (
      state?.destination === destination &&
      state.selectedRecordId === recordId
    ) {
      workspaceSaved.current = marker;
      return;
    }
    workspaceSaved.current = marker;
    void save({
      schemaVersion: 1,
      destination,
      selectedRecordId: recordId,
      tabs: [],
      filters: state?.filters ?? {},
      sort: null,
      scroll: state?.scroll ?? null,
    }).catch((caught: unknown) => {
      setWorkspaceError(
        apiErrorMessage(caught, 'Could not save this workspace.'),
      );
    });
  }, [phase, save, savedId, state]);

  async function persistRecipe(
    current: RecipeFormValues,
  ): Promise<string | null> {
    const api = clientRef.current;
    if (api === null) {
      setErrors({
        ...emptyRecipeErrors(),
        form: 'API base URL is not configured.',
      });
      return null;
    }
    const result = validateRecipeForm(current);
    if (!result.ok) {
      setErrors(result.errors);
      const fieldId = firstInvalidFieldId(result.errors, current);
      if (fieldId !== null) {
        queueMicrotask(() => {
          document.getElementById(fieldId)?.focus();
        });
      }
      return null;
    }
    const currentPhotoError = photoErrorRef.current;
    if (currentPhotoError !== undefined) {
      setErrors({
        ...emptyRecipeErrors(),
        form: currentPhotoError,
      });
      return null;
    }
    setErrors(emptyRecipeErrors());
    const nextValues = withTrailingBlankRows(result.values);
    setValues(nextValues);
    setPending(true);
    let wroteRecipe = false;
    let nextId = savedIdRef.current;
    try {
      const saved =
        nextId === null
          ? await api.createRecipe(result.input)
          : await api.updateRecipe(nextId, result.input);
      wroteRecipe = true;
      nextId = saved.id;
      if (savedIdRef.current === null) {
        clearDraftId('new');
        savedIdRef.current = saved.id;
        setSavedId(saved.id);
      }
      await syncPhoto(saved.id, result.values.removePhoto);
      clearDraftId('new');
      clearDraftId(saved.id);
      const savedForm = copyForm(nextValues);
      baselineRef.current = savedForm;
      setBaseline(savedForm);
      unsaved.setDirty(dirtySource, false);
      closing.current = true;
      return saved.id;
    } catch (caught: unknown) {
      const message = apiErrorMessage(caught, 'Could not save this recipe.');
      setErrors({
        ...emptyRecipeErrors(),
        form: wroteRecipe
          ? `The recipe was saved, but the photo could not be updated. ${message}`
          : message,
      });
      return null;
    } finally {
      setPending(false);
    }
  }

  async function saveRecipe(current: RecipeFormValues): Promise<void> {
    const id = await persistRecipe(current);
    if (id !== null) {
      closing.current = true;
      router.push(`/recipes/${id}`);
    }
  }

  async function saveFromLeave(): Promise<boolean> {
    const current = valuesRef.current;
    if (current === null || pendingRef.current) {
      return false;
    }
    const wasNew = savedIdRef.current === null;
    const id = await persistRecipe(current);
    if (id === null) {
      return false;
    }
    if (wasNew) {
      flushSync(() => {
        setSavedId(id);
      });
    }
    return true;
  }

  async function syncPhoto(id: string, removePhoto: boolean): Promise<void> {
    if (client === null) {
      throw new Error('API base URL is not configured.');
    }
    if (photoFile !== null) {
      await client.attachRecipePhoto(id, photoFile);
      setPhotoFile(null);
      replacePreview(null);
      setHadPhoto(true);
      return;
    }
    if (removePhoto && hadPhoto) {
      await client.removeRecipePhoto(id);
      setHadPhoto(false);
    }
  }

  function replacePreview(next: string | null): void {
    if (previewRef.current !== null) {
      URL.revokeObjectURL(previewRef.current);
    }
    previewRef.current = next;
    setPreviewUrl(next);
  }

  function choosePhoto(file: File | null): void {
    if (file === null) {
      setPhotoFile(null);
      replacePreview(null);
      setPhotoError(undefined);
      return;
    }
    const type = file.type.toLowerCase().split(';')[0]?.trim() ?? '';
    if (!isPhotoType(type)) {
      setPhotoFile(null);
      replacePreview(null);
      setPhotoError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size === 0) {
      setPhotoFile(null);
      replacePreview(null);
      setPhotoError('The selected image is empty.');
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setPhotoFile(null);
      replacePreview(null);
      setPhotoError('File is larger than the 10 MB limit.');
      return;
    }
    setPhotoError(undefined);
    setPhotoFile(file);
    replacePreview(URL.createObjectURL(file));
    setValues((current) =>
      current === null ? current : { ...current, removePhoto: false },
    );
  }

  if (client === null) {
    return (
      <ErrorState
        title="Could not open the recipe form"
        message="API base URL is not configured."
      />
    );
  }
  if (loadError !== null && values === null) {
    return (
      <ErrorState
        title="Could not load this recipe"
        message={loadError}
        onRetry={() => {
          setAttempt((current) => current + 1);
        }}
      />
    );
  }
  if (values === null || baseline === null) {
    return (
      <LoadingState
        label={recipeId === null ? 'Loading recipe form' : 'Loading recipe'}
      />
    );
  }

  const status = [note, draftWriteError, workspaceError]
    .filter((item): item is string => item !== null && item !== '')
    .join(' ');

  return (
    <RecipeForm
      title={
        recipeId === null && savedId === null ? 'New recipe' : 'Edit recipe'
      }
      recipeId={savedId}
      values={values}
      errors={errors}
      pending={pending}
      note={status === '' ? null : status}
      previewUrl={previewUrl}
      photoName={photoFile?.name ?? null}
      photoError={photoError}
      existingPhotoUrl={existingPhotoUrl}
      onChange={(next) => {
        setDraftWriteError(null);
        setValues(withTrailingBlankRows(next));
      }}
      onSubmit={() => {
        void saveRecipe(values);
      }}
      onDeleted={() => {
        closing.current = true;
        unsaved.setDirty(dirtySource, false);
      }}
      onPhotoFile={choosePhoto}
      onRemovePhoto={() => {
        if (photoFile !== null) {
          setPhotoFile(null);
          replacePreview(null);
          setPhotoError(undefined);
          return;
        }
        setValues({ ...values, removePhoto: true });
      }}
      onKeepPhoto={() => {
        setValues({ ...values, removePhoto: false });
      }}
    />
  );
}

function copyForm(values: RecipeFormValues): RecipeFormValues {
  return {
    ...values,
    ingredients: values.ingredients.map((row) => ({ ...row })),
    steps: values.steps.map((row) => ({ ...row })),
    extraTimes: values.extraTimes.map((row) => ({ ...row })),
  };
}

function safeRead(draftId: string): RecipeDraftRead {
  if (!isRecipeDraftId(draftId)) {
    return { status: 'invalid', message: 'The saved draft could not be read.' };
  }
  try {
    return readRecipeDraft(readSessionDraft('recipes', draftId));
  } catch (caught: unknown) {
    return {
      status: 'invalid',
      message:
        caught instanceof Error && caught.message.trim() !== ''
          ? caught.message
          : 'The saved draft could not be read.',
    };
  }
}

function clearDraftId(draftId: string): void {
  if (isRecipeDraftId(draftId)) {
    clearSessionDraft('recipes', draftId);
  }
}

function draftFailure(caught: unknown): string {
  return caught instanceof Error && caught.message.trim() !== ''
    ? caught.message
    : 'Could not keep this draft in this browser tab.';
}

function isPhotoType(type: string): boolean {
  return (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    type === 'image/pjpeg' ||
    type === 'image/png' ||
    type === 'image/webp'
  );
}
