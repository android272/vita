'use client';

import { UnsavedWorkDialog, type UnsavedWorkReason } from '@vita/ui';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

interface PendingLeave {
  reason: UnsavedWorkReason;
  resolve: (allowed: boolean) => void;
}

/** Reports whether the save succeeded. Invalid input is a failed save. */
export type UnsavedWorkSaveHandler = () => boolean | Promise<boolean>;

export interface UnsavedWorkApi {
  setDirty: (source: string, dirty: boolean) => void;
  confirmLeave: (reason: UnsavedWorkReason) => Promise<boolean>;
  /** Runs when the person confirms they want to discard unsaved work. */
  subscribeDiscard: (listener: () => void) => () => void;
  /**
   * Registers the save used by the unsaved-work dialog. The handler returns
   * true only when the source is no longer dirty because the save succeeded.
   */
  registerSave: (source: string, save: UnsavedWorkSaveHandler) => () => void;
}

const UnsavedWorkContext = createContext<UnsavedWorkApi | null>(null);

export function UnsavedWorkProvider({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  const dirty = useRef(new Set<string>());
  const discardListeners = useRef(new Set<() => void>());
  const saveHandlers = useRef(new Map<string, UnsavedWorkSaveHandler>());
  const [pending, setPending] = useState<PendingLeave | null>(null);
  const [canSave, setCanSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const pendingRef = useRef<PendingLeave | null>(null);
  const savingRef = useRef(false);

  const setDirty = useCallback((source: string, next: boolean) => {
    if (next) {
      dirty.current.add(source);
    } else {
      dirty.current.delete(source);
    }
  }, []);

  const confirmLeave = useCallback((reason: UnsavedWorkReason) => {
    if (dirty.current.size === 0) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      const next = { reason, resolve };
      pendingRef.current = next;
      setCanSave(dirtySourcesCanSave(dirty.current, saveHandlers.current));
      setPending(next);
    });
  }, []);

  const subscribeDiscard = useCallback((listener: () => void) => {
    discardListeners.current.add(listener);
    return () => {
      discardListeners.current.delete(listener);
    };
  }, []);

  const registerSave = useCallback(
    (source: string, save: UnsavedWorkSaveHandler) => {
      saveHandlers.current.set(source, save);
      return () => {
        if (saveHandlers.current.get(source) === save) {
          saveHandlers.current.delete(source);
        }
      };
    },
    [],
  );

  const api = useMemo(
    () => ({ setDirty, confirmLeave, subscribeDiscard, registerSave }),
    [confirmLeave, registerSave, setDirty, subscribeDiscard],
  );

  function finish(allowed: boolean, discard: boolean): void {
    const current = pendingRef.current;
    if (current === null || savingRef.current) {
      return;
    }
    const resolve = current.resolve;
    pendingRef.current = null;
    setPending(null);
    setSaving(false);
    if (allowed) {
      dirty.current.clear();
      if (discard) {
        for (const listener of discardListeners.current) {
          listener();
        }
      }
    }
    resolve(allowed);
  }

  async function saveAndLeave(): Promise<void> {
    const current = pendingRef.current;
    if (current === null || savingRef.current) {
      return;
    }
    const sources = [...dirty.current];
    const handlers = sources.map((source) => saveHandlers.current.get(source));
    if (
      sources.length === 0 ||
      handlers.some((handler) => handler === undefined)
    ) {
      finish(false, false);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    pendingRef.current = current;
    try {
      for (const handler of handlers) {
        if (handler === undefined) {
          finishAfterSave(false);
          return;
        }
        const saved = await handler();
        if (!saved) {
          finishAfterSave(false);
          return;
        }
      }
      finishAfterSave(true);
    } catch {
      finishAfterSave(false);
    }
  }

  function finishAfterSave(saved: boolean): void {
    const current = pendingRef.current;
    savingRef.current = false;
    setSaving(false);
    if (current === null) {
      return;
    }
    pendingRef.current = null;
    setPending(null);
    if (saved) {
      dirty.current.clear();
    }
    current.resolve(saved);
  }

  return (
    <UnsavedWorkContext.Provider value={api}>
      {children}
      <UnsavedWorkDialog
        open={pending !== null}
        canSave={canSave}
        pending={saving}
        onStay={() => {
          finish(false, false);
        }}
        onDiscard={() => {
          finish(true, true);
        }}
        onSave={() => {
          void saveAndLeave();
        }}
      />
    </UnsavedWorkContext.Provider>
  );
}

export function useUnsavedWork(): UnsavedWorkApi {
  const value = useContext(UnsavedWorkContext);
  if (value === null) {
    throw new Error('useUnsavedWork must be used within UnsavedWorkProvider.');
  }
  return value;
}

function dirtySourcesCanSave(
  sources: ReadonlySet<string>,
  handlers: ReadonlyMap<string, UnsavedWorkSaveHandler>,
): boolean {
  if (sources.size === 0) {
    return false;
  }
  for (const source of sources) {
    if (!handlers.has(source)) {
      return false;
    }
  }
  return true;
}
