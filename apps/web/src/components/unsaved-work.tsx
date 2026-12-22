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

export interface UnsavedWorkApi {
  setDirty: (source: string, dirty: boolean) => void;
  confirmLeave: (reason: UnsavedWorkReason) => Promise<boolean>;
  /** Runs when the person confirms they want to discard unsaved work. */
  subscribeDiscard: (listener: () => void) => () => void;
}

const UnsavedWorkContext = createContext<UnsavedWorkApi | null>(null);

export function UnsavedWorkProvider({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  const dirty = useRef(new Set<string>());
  const discardListeners = useRef(new Set<() => void>());
  const [pending, setPending] = useState<PendingLeave | null>(null);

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
      setPending({ reason, resolve });
    });
  }, []);

  const subscribeDiscard = useCallback((listener: () => void) => {
    discardListeners.current.add(listener);
    return () => {
      discardListeners.current.delete(listener);
    };
  }, []);

  const api = useMemo(
    () => ({ setDirty, confirmLeave, subscribeDiscard }),
    [confirmLeave, setDirty, subscribeDiscard],
  );

  function finish(allowed: boolean): void {
    const resolve = pending?.resolve;
    setPending(null);
    if (allowed) {
      dirty.current.clear();
      for (const listener of discardListeners.current) {
        listener();
      }
    }
    resolve?.(allowed);
  }

  return (
    <UnsavedWorkContext.Provider value={api}>
      {children}
      <UnsavedWorkDialog
        open={pending !== null}
        reason={pending?.reason ?? 'navigate'}
        onStay={() => {
          finish(false);
        }}
        onDiscard={() => {
          finish(true);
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
